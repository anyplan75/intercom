import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 */
import {
  ClientEvents,
  ServerEvents,
  coerceRoleForFeatures,
  normalizeChannel,
  normalizeRole,
  normalizeTransmitScope,
  normalizeTransmitTarget,
  normalizeVoiceAccess,
  senderCanDeliver,
  type CallPingPayload,
  type CaptionTextPayload,
  type ChannelSetPayload,
  type MacroSendPayload,
  type MuteSetPayload,
  type RoomJoinPayload,
  type SignalAnswerPayload,
  type SignalIcePayload,
  type SignalOfferPayload,
  type TallySetPayload,
  type CrossAllowSetPayload,
  type TransmitTargetSetPayload,
  type VoiceAccessSetPayload,
  type VoiceClipCancelPayload,
  type VoiceClipEndedPayload,
  type VoiceClipEnqueuePayload,
} from "@intercom/types";
import {
  buildCaptionMirrorEvent,
  publishCaptionMirror,
} from "./captionMirror";
import { captionStore } from "./captionStore";
import { config } from "./config";
import { verifyJoinToken } from "./joinToken";
import { verifyLoginToken } from "./accounts";
import { findRosterByPhone, listRoster } from "./roster";
import { KNOWN_MACRO_IDS, macroLabel } from "./presets";
import { clearRoomInvite } from "./roomInvites";
import { publicPeer, rooms } from "./rooms";
import { voiceQueue } from "./voiceQueue";

function afterPeerLeft(roomId: string, participantCount: number): void {
  if (participantCount === 0) {
    captionStore.flushRoom(roomId);
    // 방 비면 초대 비번도 지움 — 다음 초대자가 새로 정함
    clearRoomInvite(roomId);
  }
}

const TALLIES = new Set(["none", "preview", "program"]);
const MACROS = KNOWN_MACRO_IDS;

function fail(
  socket: { emit: (e: string, p: unknown) => void },
  ack: unknown,
  code: string,
  message: string,
) {
  const err = { code, message };
  socket.emit(ServerEvents.error, err);
  if (typeof ack === "function") ack({ ok: false, ...err });
}

export function attachSignaling(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors:
      config.corsOrigin.length > 0
        ? { origin: config.corsOrigin, credentials: true }
        : config.nodeEnv === "production"
          ? { origin: false }
          : { origin: true },
    // 짧은 음성 클립(base64) 허용
    maxHttpBufferSize: 2e6,
  });

  voiceQueue.setHandlers({
    onState: (roomId, state) => {
      io.to(`room:${roomId}`).emit(ServerEvents.voiceQueueState, state);
    },
    onGrant: (socketId, grant) => {
      io.to(socketId).emit(ServerEvents.voiceClipGrant, grant);
    },
    onPlaying: (roomId, clip) => {
      const payload = {
        clipId: clip.clipId,
        fromPeerId: clip.fromPeerId,
        nickname: clip.nickname,
        role: clip.role,
        durationMs: clip.durationMs,
        priority: clip.priority,
        at: new Date().toISOString(),
      };
      io.to(`room:${roomId}`).emit(ServerEvents.voiceClipPlaying, payload);
    },
    onStop: (roomId, clipId, reason) => {
      io.to(`room:${roomId}`).emit(ServerEvents.voiceClipStop, { clipId, reason });
    },
  });

  io.on("connection", (socket) => {
    socket.on(ClientEvents.roomJoin, (payload: RoomJoinPayload, ack?) => {
      if (!payload?.roomId?.trim() || (!payload?.loginToken && !payload?.nickname?.trim())) {
        fail(socket, ack, "bad_join", "roomId와 nickname이 필요합니다");
        return;
      }
      const roomIdNorm = payload.roomId.trim().toUpperCase();
      const tokenCheck = verifyJoinToken(payload.joinToken, roomIdNorm);
      if (!tokenCheck.ok) {
        fail(socket, ack, tokenCheck.code, tokenCheck.message);
        return;
      }
      // 상황실: 관리자 발급 링크(via=ops)만. 일반 티켓으로 ops 선택 불가.
      // 게스트: 제품에서 제거 — 입장 거부.
      let rawRole = normalizeRole(payload.role);
      let nickname = payload.nickname.trim();
      let phone = "";
      let branchHint = payload.branchPath;
      if (payload.loginToken) {
        const login = verifyLoginToken(payload.loginToken);
        if (!login.ok) {
          fail(socket, ack, login.code, login.message);
          return;
        }
        nickname = login.claims.name;
        phone = login.claims.phone;
        const roster = listRoster(roomIdNorm);
        const member = findRosterByPhone(roomIdNorm, phone);
        if (member && tokenCheck.claims.via !== "ops") {
          rawRole = member.role;
          branchHint = member.branchPath;
        } else if (
          roster.length > 0 &&
          tokenCheck.claims.via !== "host" &&
          tokenCheck.claims.via !== "ops"
        ) {
          fail(
            socket,
            ack,
            "not_on_roster",
            "팀 구성에 없는 전화번호입니다. 총괄 또는 감독에게 등록을 요청하세요",
          );
          return;
        }
      }
      if (tokenCheck.claims.via === "ops") {
        rawRole = "ops";
      } else if (rawRole === "ops") {
        fail(
          socket,
          ack,
          "ops_link_required",
          "상황실은 관리자가 발급한 링크로만 입장할 수 있습니다",
        );
        return;
      }
      if (rawRole === "guest") {
        fail(socket, ack, "guest_disabled", "게스트 역할은 사용하지 않습니다");
        return;
      }
      // 초대 입장(게스트 경로)은 총괄이 될 수 없다. 총괄은 호스트 토큰으로만.
      if (rawRole === "lead" && tokenCheck.claims.via !== "host") {
        fail(socket, ack, "lead_host_required", "총괄은 총괄로 시작할 때만 입장할 수 있습니다");
        return;
      }
      const role = rawRole
        ? coerceRoleForFeatures(rawRole, config.features)
        : null;
      const channel = normalizeChannel(payload.channel);
      if (!role) {
        fail(
          socket,
          ack,
          rawRole && !coerceRoleForFeatures(rawRole, config.features)
            ? "feature_locked"
            : "bad_role",
          rawRole && !coerceRoleForFeatures(rawRole, config.features)
            ? "이 역할은 현재 계약 티어에서 잠겨 있습니다"
            : "역할이 올바르지 않습니다",
        );
        return;
      }
      if (!channel) {
        fail(socket, ack, "bad_channel", "채널이 올바르지 않습니다");
        return;
      }

      const result = rooms.join(
        socket.id,
        roomIdNorm,
        nickname,
        role,
        channel,
        payload.peerId,
        branchHint,
        payload.parentPeerId,
        phone,
      );

      if ("error" in result) {
        fail(socket, ack, result.error, result.message);
        return;
      }

      if (result.replacedSocketId) {
        io.to(result.replacedSocketId).emit(ServerEvents.error, {
          code: "replaced",
          message: "다른 기기에서 같은 peerId로 입장했습니다",
        });
        const old = io.sockets.sockets.get(result.replacedSocketId);
        old?.disconnect(true);
      }

      void socket.join(`room:${result.room.roomId}`);
      socket.emit(ServerEvents.roomState, result.room);
      socket.to(`room:${result.room.roomId}`).emit(ServerEvents.peerJoined, {
        peer: publicPeer(result.peer),
        room: result.room,
      });
      socket.to(`room:${result.room.roomId}`).emit(ServerEvents.hostChanged, {
        hostPeerId: result.room.hostPeerId,
        room: result.room,
      });

      // 입장 직후 현재 음성 큐 스냅샷
      socket.emit(ServerEvents.voiceQueueState, voiceQueue.getState(result.room.roomId));

      if (typeof ack === "function") {
        ack({ ok: true, self: publicPeer(result.peer), room: result.room });
      }
    });

    socket.on(ClientEvents.roomLeave, (ack?) => {
      const left = rooms.leave(socket.id);
      if (left) {
        void socket.leave(`room:${left.room.roomId}`);
        socket.to(`room:${left.room.roomId}`).emit(ServerEvents.peerLeft, {
          peerId: left.peer.peerId,
          room: left.room,
        });
        socket.to(`room:${left.room.roomId}`).emit(ServerEvents.hostChanged, {
          hostPeerId: left.room.hostPeerId,
          room: left.room,
        });
        afterPeerLeft(left.room.roomId, left.room.participants.length);
      }
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.channelSet, (payload: ChannelSetPayload, ack?) => {
      const channel = normalizeChannel(payload?.channel);
      if (!channel) {
        fail(socket, ack, "bad_channel", "채널이 올바르지 않습니다");
        return;
      }
      const peer = rooms.setChannel(socket.id, channel);
      if (!peer) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, { peer: publicPeer(peer) });
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.muteSet, (payload: MuteSetPayload, ack?) => {
      const peer = rooms.setMuted(socket.id, Boolean(payload?.muted));
      if (!peer) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, { peer: publicPeer(peer) });
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.tallySet, (payload: TallySetPayload, ack?) => {
      if (!payload?.targetPeerId || !TALLIES.has(payload.tally)) {
        fail(socket, ack, "bad_tally", "targetPeerId와 tally가 필요합니다");
        return;
      }
      const result = rooms.setTally(socket.id, payload.targetPeerId, payload.tally);
      if ("error" in result) {
        fail(
          socket,
          ack,
          result.error,
          result.error === "forbidden"
            ? "감독·스위처만 탈리를 바꿀 수 있습니다"
            : "탈리를 바꿀 수 없습니다",
        );
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, {
        peer: publicPeer(result.target),
      });
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.allCallStart, (ack?) => {
      const result = rooms.startAllCall(socket.id);
      if ("error" in result) {
        fail(
          socket,
          ack,
          result.error,
          result.error === "forbidden" ? "감독만 ALL-CALL을 켤 수 있습니다" : "방에 입장하세요",
        );
        return;
      }
      io.to(`room:${result.room.roomId}`).emit(ServerEvents.allCallStarted, {
        byPeerId: result.peer.peerId,
        nickname: result.peer.nickname,
        room: result.room,
      });
      io.to(`room:${result.room.roomId}`).emit(ServerEvents.roomState, result.room);
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.allCallStop, (ack?) => {
      const result = rooms.stopAllCall(socket.id);
      if ("error" in result) {
        fail(
          socket,
          ack,
          result.error,
          result.error === "forbidden" ? "감독만 ALL-CALL을 끌 수 있습니다" : "방에 입장하세요",
        );
        return;
      }
      io.to(`room:${result.room.roomId}`).emit(ServerEvents.allCallStopped, {
        byPeerId: result.peer.peerId,
        nickname: result.peer.nickname,
        room: result.room,
      });
      io.to(`room:${result.room.roomId}`).emit(ServerEvents.roomState, result.room);
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.transmitTargetSet, (payload: TransmitTargetSetPayload, ack?) => {
      const tree = config.features.roleTree;
      const target = payload?.target
        ? normalizeTransmitTarget(payload.target)
        : null;
      const scope = payload?.scope
        ? normalizeTransmitScope(payload.scope)
        : null;
      if (tree) {
        if (!scope && !target) {
          fail(socket, ack, "bad_target", "송신 대상이 올바르지 않습니다");
          return;
        }
      } else if (!target) {
        fail(socket, ack, "bad_target", "송신 대상이 올바르지 않습니다");
        return;
      }
      const result = rooms.setTransmitTarget(socket.id, {
        target: target || undefined,
        scope: scope || undefined,
        peerIds: payload?.peerIds,
        teamSlots: payload?.teamSlots,
      });
      if ("error" in result) {
        fail(
          socket,
          ack,
          result.error,
          result.error === "forbidden"
            ? "총괄 또는 감독만 송신 대상을 바꿀 수 있습니다"
            : result.error === "bad_target"
              ? "송신 대상이 올바르지 않습니다"
              : "방에 입장한 뒤 사용하세요",
        );
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, { peer: publicPeer(result) });
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.crossAllowSet, (payload: CrossAllowSetPayload, ack?) => {
      if (!payload?.targetPeerId || typeof payload.allow !== "boolean") {
        fail(socket, ack, "bad_target", "허용 대상이 올바르지 않습니다");
        return;
      }
      const result = rooms.setCrossAllow(
        socket.id,
        payload.targetPeerId,
        payload.allow,
      );
      if ("error" in result) {
        fail(
          socket,
          ack,
          result.error,
          result.error === "forbidden"
            ? "타 팀 허용은 감독과 팀원만 바꿀 수 있습니다"
            : result.error === "missing_peer"
              ? "대상 참가자를 찾을 수 없습니다"
              : result.error === "bad_target"
                ? "다른 팀의 감독·팀원만 허용할 수 있습니다"
                : "방에 입장한 뒤 사용하세요",
        );
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, { peer: publicPeer(result) });
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.voiceAccessSet, (payload: VoiceAccessSetPayload, ack?) => {
      const access = normalizeVoiceAccess(payload?.access);
      if (!payload?.targetPeerId || !access) {
        fail(socket, ack, "bad_access", "targetPeerId와 access가 필요합니다");
        return;
      }
      const result = rooms.setVoiceAccess(socket.id, payload.targetPeerId, access);
      if ("error" in result) {
        fail(
          socket,
          ack,
          result.error,
          result.error === "forbidden"
            ? "총괄만 게스트 음성 권한을 바꿀 수 있습니다"
            : "대상 참가자를 찾을 수 없습니다",
        );
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, {
        peer: publicPeer(result.target),
      });
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.voiceClipEnqueue, (payload: VoiceClipEnqueuePayload, ack?) => {
      const ctx = rooms.getBySocket(socket.id);
      if (!ctx) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      const result = voiceQueue.enqueue({
        roomId: ctx.room.roomId,
        peer: ctx.peer,
        mimeType: payload?.mimeType || "audio/webm",
        durationMs: payload?.durationMs || 0,
        audioBase64: payload?.audioBase64 || "",
      });
      if (!result.ok) {
        fail(socket, ack, result.code, result.message);
        return;
      }
      if (typeof ack === "function") {
        ack({ ok: true, clipId: result.clipId, queue: result.state });
      }
    });

    socket.on(ClientEvents.voiceClipCancel, (payload: VoiceClipCancelPayload, ack?) => {
      const ctx = rooms.getBySocket(socket.id);
      if (!ctx) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      if (!payload?.clipId) {
        fail(socket, ack, "bad_clip", "clipId가 필요합니다");
        return;
      }
      const result = voiceQueue.cancel(
        ctx.room.roomId,
        payload.clipId,
        ctx.peer.peerId,
        ctx.peer.role === "lead",
      );
      if (!result.ok) {
        fail(socket, ack, result.code, result.message);
        return;
      }
      if (typeof ack === "function") ack({ ok: true, queue: result.state });
    });

    socket.on(ClientEvents.voiceClipEnded, (payload: VoiceClipEndedPayload, ack?) => {
      const ctx = rooms.getBySocket(socket.id);
      if (!ctx) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      if (payload?.clipId) {
        voiceQueue.ended(ctx.room.roomId, payload.clipId, ctx.peer.peerId);
      }
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.captionText, (payload: CaptionTextPayload, ack?) => {
      const ctx = rooms.getBySocket(socket.id);
      if (!ctx) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      const text = (payload?.text || "").trim();
      if (!text) {
        if (typeof ack === "function") ack({ ok: true });
        return;
      }
      const interim = Boolean(payload.interim);
      const event = {
        fromPeerId: ctx.peer.peerId,
        nickname: ctx.peer.nickname,
        role: ctx.peer.role,
        text: text.slice(0, 500),
        interim,
        at: new Date().toISOString(),
        branchPath: ctx.peer.branchPath || "",
      };
      if (!interim) {
        captionStore.append({
          roomId: ctx.room.roomId,
          peerId: ctx.peer.peerId,
          nickname: ctx.peer.nickname,
          role: ctx.peer.role,
          text: event.text,
          timestamp: event.at,
        });
      }
      // 발신자 로컬 표시 + 가지/송신대상 + 상황실 미러
      for (const sid of rooms.reachableSocketIds(socket.id)) {
        io.to(sid).emit(ServerEvents.captionText, event);
      }
      // 외부 상황실(GPS Tracker 등) 연동 자리 — stub publisher
      publishCaptionMirror(
        buildCaptionMirrorEvent({
          roomId: ctx.room.roomId,
          fromPeerId: event.fromPeerId,
          nickname: event.nickname,
          role: event.role,
          branchPath: event.branchPath,
          text: event.text,
          interim,
          at: event.at,
        }),
      );
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.macroSend, (payload: MacroSendPayload, ack?) => {
      const ctx = rooms.getBySocket(socket.id);
      if (!ctx) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      if (!MACROS.has(payload?.macroId)) {
        fail(socket, ack, "bad_macro", "매크로가 올바르지 않습니다");
        return;
      }
      const label = macroLabel(payload.macroId);
      const event = {
        fromPeerId: ctx.peer.peerId,
        nickname: ctx.peer.nickname,
        role: ctx.peer.role,
        macroId: payload.macroId,
        label,
        at: new Date().toISOString(),
      };
      captionStore.append({
        roomId: ctx.room.roomId,
        peerId: ctx.peer.peerId,
        nickname: ctx.peer.nickname,
        role: ctx.peer.role,
        text: `[${label}]`,
        timestamp: event.at,
      });
      for (const sid of rooms.reachableSocketIds(socket.id)) {
        io.to(sid).emit(ServerEvents.macro, event);
      }
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.callPing, (payload: CallPingPayload, ack?) => {
      const ctx = rooms.getBySocket(socket.id);
      if (!ctx) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      const target = rooms.getPeer(ctx.room.roomId, payload?.toPeerId || "");
      if (!target) {
        fail(socket, ack, "missing_peer", "상대를 찾을 수 없습니다");
        return;
      }
      if (
        config.features.roleTree &&
        !senderCanDeliver(ctx.peer, target, true, ctx.room.allCallActive)
      ) {
        fail(socket, ack, "forbidden", "선택한 대상에게만 호출할 수 있습니다");
        return;
      }
      io.to(target.socketId).emit(ServerEvents.callPing, {
        fromPeerId: ctx.peer.peerId,
        nickname: ctx.peer.nickname,
        at: new Date().toISOString(),
      });
      if (typeof ack === "function") ack({ ok: true });
    });

    const forwardSignal = (
      event:
        | typeof ServerEvents.signalOffer
        | typeof ServerEvents.signalAnswer
        | typeof ServerEvents.signalIce,
      toPeerId: string,
      body: Record<string, unknown>,
    ) => {
      const ctx = rooms.getBySocket(socket.id);
      if (!ctx) {
        socket.emit(ServerEvents.error, {
          code: "not_in_room",
          message: "방에 입장한 뒤 사용하세요",
        });
        return;
      }
      const target = rooms.getPeer(ctx.room.roomId, toPeerId);
      if (!target) {
        socket.emit(ServerEvents.error, {
          code: "missing_peer",
          message: "상대를 찾을 수 없습니다",
        });
        return;
      }
      io.to(target.socketId).emit(event, {
        ...body,
        fromPeerId: ctx.peer.peerId,
      });
    };

    socket.on(ClientEvents.signalOffer, (payload: SignalOfferPayload) => {
      if (!payload?.toPeerId || !payload?.sdp) return;
      forwardSignal(ServerEvents.signalOffer, payload.toPeerId, { sdp: payload.sdp });
    });

    socket.on(ClientEvents.signalAnswer, (payload: SignalAnswerPayload) => {
      if (!payload?.toPeerId || !payload?.sdp) return;
      forwardSignal(ServerEvents.signalAnswer, payload.toPeerId, { sdp: payload.sdp });
    });

    socket.on(ClientEvents.signalIce, (payload: SignalIcePayload) => {
      if (!payload?.toPeerId) return;
      forwardSignal(ServerEvents.signalIce, payload.toPeerId, {
        candidate: payload.candidate ?? null,
      });
    });

    socket.on("disconnect", () => {
      const left = rooms.leave(socket.id);
      if (!left) return;
      afterPeerLeft(left.room.roomId, left.room.participants.length);
      socket.to(`room:${left.room.roomId}`).emit(ServerEvents.peerLeft, {
        peerId: left.peer.peerId,
        room: left.room,
      });
      socket.to(`room:${left.room.roomId}`).emit(ServerEvents.hostChanged, {
        hostPeerId: left.room.hostPeerId,
        room: left.room,
      });
    });
  });

  return io;
}
