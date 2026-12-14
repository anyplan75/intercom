import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import {
  ClientEvents,
  MACRO_LABELS,
  ServerEvents,
  normalizeChannel,
  normalizeRole,
  normalizeTransmitTarget,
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
  type TransmitTargetSetPayload,
} from "@intercom/types";
import { captionStore } from "./captionStore";
import { config } from "./config";
import { rooms } from "./rooms";

function afterPeerLeft(roomId: string, participantCount: number): void {
  if (participantCount === 0) {
    captionStore.flushRoom(roomId);
  }
}

const TALLIES = new Set(["none", "preview", "program"]);
const MACROS = new Set(Object.keys(MACRO_LABELS));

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
        : { origin: true },
  });

  io.on("connection", (socket) => {
    socket.on(ClientEvents.roomJoin, (payload: RoomJoinPayload, ack?) => {
      if (!payload?.roomId?.trim() || !payload?.nickname?.trim()) {
        fail(socket, ack, "bad_join", "roomId와 nickname이 필요합니다");
        return;
      }
      const role = normalizeRole(payload.role);
      const channel = normalizeChannel(payload.channel);
      if (!role) {
        fail(socket, ack, "bad_role", "역할이 올바르지 않습니다");
        return;
      }
      if (!channel) {
        fail(socket, ack, "bad_channel", "채널이 올바르지 않습니다");
        return;
      }

      const result = rooms.join(
        socket.id,
        payload.roomId.trim().toUpperCase(),
        payload.nickname.trim(),
        role,
        channel,
        payload.peerId,
      );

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
        peer: result.peer,
        room: result.room,
      });
      socket.to(`room:${result.room.roomId}`).emit(ServerEvents.hostChanged, {
        hostPeerId: result.room.hostPeerId,
        room: result.room,
      });

      if (typeof ack === "function") {
        ack({ ok: true, self: result.peer, room: result.room });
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
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, { peer });
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.muteSet, (payload: MuteSetPayload, ack?) => {
      const peer = rooms.setMuted(socket.id, Boolean(payload?.muted));
      if (!peer) {
        fail(socket, ack, "not_in_room", "방에 입장한 뒤 사용하세요");
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, { peer });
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
        peer: result.target,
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
      const target = normalizeTransmitTarget(payload?.target);
      if (!target) {
        fail(socket, ack, "bad_target", "송신 대상이 올바르지 않습니다");
        return;
      }
      const result = rooms.setTransmitTarget(socket.id, target);
      if ("error" in result) {
        fail(
          socket,
          ack,
          result.error,
          result.error === "forbidden" ? "총괄만 송신 대상을 바꿀 수 있습니다" : "방에 입장한 뒤 사용하세요",
        );
        return;
      }
      const ctx = rooms.getBySocket(socket.id)!;
      io.to(`room:${ctx.room.roomId}`).emit(ServerEvents.peerUpdated, { peer: result });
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
      // 발신자 로컬 표시 + 총괄 송신 대상에 맞는 피어만
      for (const sid of rooms.reachableSocketIds(socket.id)) {
        io.to(sid).emit(ServerEvents.captionText, event);
      }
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
      const label = MACRO_LABELS[payload.macroId as keyof typeof MACRO_LABELS];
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
