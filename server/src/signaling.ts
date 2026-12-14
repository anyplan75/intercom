import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import {
  ClientEvents,
  ServerEvents,
  type CallIdPayload,
  type CallInvitePayload,
  type DeviceRegisterPayload,
  type SignalAnswerPayload,
  type SignalIcePayload,
  type SignalOfferPayload,
} from "@intercom/types";
import { config } from "./config";
import { presence } from "./presence";

function peerSocketId(
  call: { fromDeviceId: string; toDeviceId: string },
  myDeviceId: string,
): string | undefined {
  const otherId =
    call.fromDeviceId === myDeviceId ? call.toDeviceId : call.fromDeviceId;
  return presence.getByDevice(otherId)?.socketId;
}

export function attachSignaling(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors:
      config.corsOrigin.length > 0
        ? { origin: config.corsOrigin, credentials: true }
        : { origin: true },
  });

  io.on("connection", (socket) => {
    socket.on(ClientEvents.register, (payload: DeviceRegisterPayload, ack?) => {
      if (!payload?.deviceId?.trim() || !payload?.displayName?.trim()) {
        const err = { code: "bad_register", message: "deviceId와 displayName이 필요합니다" };
        socket.emit(ServerEvents.error, err);
        if (typeof ack === "function") ack({ ok: false, ...err });
        return;
      }

      const device = presence.register(
        socket.id,
        payload.deviceId.trim(),
        payload.displayName.trim(),
        payload.role || "both",
      );
      const devices = presence.list();
      socket.emit(ServerEvents.deviceList, { devices });
      socket.broadcast.emit(ServerEvents.deviceJoined, { device });
      if (typeof ack === "function") {
        ack({ ok: true, device, devices });
      }
    });

    socket.on(ClientEvents.listDevices, (ack?) => {
      const devices = presence.list();
      socket.emit(ServerEvents.deviceList, { devices });
      if (typeof ack === "function") ack({ ok: true, devices });
    });

    socket.on(ClientEvents.callInvite, (payload: CallInvitePayload, ack?) => {
      const me = presence.getBySocket(socket.id);
      if (!me) {
        const err = { code: "not_registered", message: "먼저 device:register 하세요" };
        socket.emit(ServerEvents.error, err);
        if (typeof ack === "function") ack({ ok: false, ...err });
        return;
      }
      if (!payload?.toDeviceId) {
        const err = { code: "bad_invite", message: "toDeviceId가 필요합니다" };
        socket.emit(ServerEvents.error, err);
        if (typeof ack === "function") ack({ ok: false, ...err });
        return;
      }
      if (payload.toDeviceId === me.deviceId) {
        const err = { code: "bad_invite", message: "자기 자신에게는 걸 수 없습니다" };
        socket.emit(ServerEvents.error, err);
        if (typeof ack === "function") ack({ ok: false, ...err });
        return;
      }
      const target = presence.getByDevice(payload.toDeviceId);
      if (!target) {
        const err = { code: "offline", message: "상대 기기가 오프라인입니다" };
        socket.emit(ServerEvents.error, err);
        if (typeof ack === "function") ack({ ok: false, ...err });
        return;
      }

      const call = presence.createCall(me.deviceId, target.deviceId, payload.callId);
      io.to(target.socketId).emit(ServerEvents.callIncoming, {
        call,
        from: me,
      });
      if (typeof ack === "function") ack({ ok: true, call });
    });

    socket.on(ClientEvents.callAccept, (payload: CallIdPayload, ack?) => {
      const me = presence.getBySocket(socket.id);
      const call = payload?.callId ? presence.getCall(payload.callId) : undefined;
      if (!me || !call || call.toDeviceId !== me.deviceId) {
        const err = { code: "bad_accept", message: "받을 수 없는 통화입니다" };
        socket.emit(ServerEvents.error, err);
        if (typeof ack === "function") ack({ ok: false, ...err });
        return;
      }
      presence.setCallState(call.callId, "active");
      const peer = presence.getByDevice(call.fromDeviceId);
      if (peer) {
        io.to(peer.socketId).emit(ServerEvents.callAccepted, { call, by: me });
      }
      if (typeof ack === "function") ack({ ok: true, call });
    });

    socket.on(ClientEvents.callReject, (payload: CallIdPayload, ack?) => {
      const me = presence.getBySocket(socket.id);
      const call = payload?.callId ? presence.getCall(payload.callId) : undefined;
      if (!me || !call) {
        const err = { code: "bad_reject", message: "거절할 통화가 없습니다" };
        socket.emit(ServerEvents.error, err);
        if (typeof ack === "function") ack({ ok: false, ...err });
        return;
      }
      presence.setCallState(call.callId, "ended");
      const peerId = peerSocketId(call, me.deviceId);
      if (peerId) {
        io.to(peerId).emit(ServerEvents.callRejected, { call, by: me });
      }
      if (typeof ack === "function") ack({ ok: true });
    });

    socket.on(ClientEvents.callEnd, (payload: CallIdPayload, ack?) => {
      const me = presence.getBySocket(socket.id);
      const call = payload?.callId ? presence.getCall(payload.callId) : undefined;
      if (!me || !call) {
        if (typeof ack === "function") ack({ ok: true });
        return;
      }
      presence.setCallState(call.callId, "ended");
      const peerId = peerSocketId(call, me.deviceId);
      if (peerId) {
        io.to(peerId).emit(ServerEvents.callEnded, { call, by: me });
      }
      if (typeof ack === "function") ack({ ok: true });
    });

    const forwardSignal = <T extends { callId: string }>(
      event: typeof ServerEvents.signalOffer | typeof ServerEvents.signalAnswer | typeof ServerEvents.signalIce,
      payload: T,
    ) => {
      const me = presence.getBySocket(socket.id);
      const call = payload?.callId ? presence.getCall(payload.callId) : undefined;
      if (!me || !call) {
        socket.emit(ServerEvents.error, {
          code: "bad_signal",
          message: "통화가 없거나 등록되지 않았습니다",
        });
        return;
      }
      if (me.deviceId !== call.fromDeviceId && me.deviceId !== call.toDeviceId) {
        socket.emit(ServerEvents.error, {
          code: "forbidden",
          message: "이 통화의 참가자가 아닙니다",
        });
        return;
      }
      const peerId = peerSocketId(call, me.deviceId);
      if (peerId) {
        io.to(peerId).emit(event, { ...payload, fromDeviceId: me.deviceId });
      }
    };

    socket.on(ClientEvents.signalOffer, (payload: SignalOfferPayload) => {
      forwardSignal(ServerEvents.signalOffer, payload);
    });
    socket.on(ClientEvents.signalAnswer, (payload: SignalAnswerPayload) => {
      forwardSignal(ServerEvents.signalAnswer, payload);
    });
    socket.on(ClientEvents.signalIce, (payload: SignalIcePayload) => {
      forwardSignal(ServerEvents.signalIce, payload);
    });

    socket.on("disconnect", () => {
      const left = presence.unregister(socket.id);
      if (!left) return;
      const ended = presence.endCallsForDevice(left.deviceId);
      socket.broadcast.emit(ServerEvents.deviceLeft, { device: left });
      for (const call of ended) {
        const peerId = peerSocketId(call, left.deviceId);
        if (peerId) {
          io.to(peerId).emit(ServerEvents.callEnded, {
            call,
            by: left,
            reason: "peer_disconnect",
          });
        }
      }
    });
  });

  return io;
}
