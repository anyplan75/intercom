import type { CallSession, DeviceInfo, DeviceRole } from "@intercom/types";
import { randomUUID } from "node:crypto";

/** 메모리 상주 장치·통화 목록 (1단계: DB 없음) */
class PresenceStore {
  private bySocket = new Map<string, DeviceInfo>();
  private byDevice = new Map<string, DeviceInfo>();
  private calls = new Map<string, CallSession>();

  register(
    socketId: string,
    deviceId: string,
    displayName: string,
    role: DeviceRole = "both",
  ): DeviceInfo {
    const existing = this.byDevice.get(deviceId);
    if (existing && existing.socketId !== socketId) {
      this.bySocket.delete(existing.socketId);
    }

    const info: DeviceInfo = {
      deviceId,
      displayName,
      role,
      socketId,
      connectedAt: new Date().toISOString(),
    };
    this.bySocket.set(socketId, info);
    this.byDevice.set(deviceId, info);
    return info;
  }

  unregister(socketId: string): DeviceInfo | undefined {
    const info = this.bySocket.get(socketId);
    if (!info) return undefined;
    this.bySocket.delete(socketId);
    const current = this.byDevice.get(info.deviceId);
    if (current?.socketId === socketId) {
      this.byDevice.delete(info.deviceId);
    }
    return info;
  }

  getBySocket(socketId: string): DeviceInfo | undefined {
    return this.bySocket.get(socketId);
  }

  getByDevice(deviceId: string): DeviceInfo | undefined {
    return this.byDevice.get(deviceId);
  }

  list(): DeviceInfo[] {
    return [...this.byDevice.values()].sort((a, b) =>
      a.displayName.localeCompare(b.displayName, "ko"),
    );
  }

  count(): number {
    return this.byDevice.size;
  }

  createCall(fromDeviceId: string, toDeviceId: string, callId?: string): CallSession {
    const call: CallSession = {
      callId: callId || randomUUID(),
      fromDeviceId,
      toDeviceId,
      state: "ringing",
      createdAt: new Date().toISOString(),
    };
    this.calls.set(call.callId, call);
    return call;
  }

  getCall(callId: string): CallSession | undefined {
    return this.calls.get(callId);
  }

  setCallState(callId: string, state: CallSession["state"]): CallSession | undefined {
    const call = this.calls.get(callId);
    if (!call) return undefined;
    call.state = state;
    if (state === "ended") {
      this.calls.delete(callId);
    }
    return call;
  }

  /** 끊긴 기기가 관련된 통화 종료 */
  endCallsForDevice(deviceId: string): CallSession[] {
    const ended: CallSession[] = [];
    for (const [id, call] of this.calls) {
      if (call.fromDeviceId === deviceId || call.toDeviceId === deviceId) {
        call.state = "ended";
        this.calls.delete(id);
        ended.push(call);
      }
    }
    return ended;
  }
}

export const presence = new PresenceStore();
