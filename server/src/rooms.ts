import { randomUUID } from "node:crypto";
import {
  canControlAllCall,
  canControlTally,
  canReceiveVoice,
  canSetTransmitTarget,
  canSetVoiceAccess,
  isCrewRole,
  matchesTransmitTarget,
  type ChannelId,
  type IntercomRole,
  type RoomParticipant,
  type RoomState,
  type TallyState,
  type TransmitTarget,
  type VoiceAccess,
} from "@intercom/types";
import { voiceQueue } from "./voiceQueue";

interface RoomRecord {
  roomId: string;
  hostPeerId: string | null;
  allCallActive: boolean;
  allCallByPeerId: string | null;
  peers: Map<string, RoomParticipant>;
}

function pickHost(peers: Map<string, RoomParticipant>): string | null {
  const list = [...peers.values()];
  if (list.length === 0) return null;
  // 총괄(lead) 우선 — 옛 director
  const lead = list.find((p) => p.role === "lead");
  if (lead) return lead.peerId;
  return [...list].sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))[0]!.peerId;
}

function refreshHostFlags(room: RoomRecord): void {
  const hostId = pickHost(room.peers);
  room.hostPeerId = hostId;
  for (const peer of room.peers.values()) {
    peer.isHost = peer.peerId === hostId;
  }
}

function toState(room: RoomRecord): RoomState {
  return {
    roomId: room.roomId,
    hostPeerId: room.hostPeerId,
    allCallActive: room.allCallActive,
    participants: [...room.peers.values()].sort((a, b) =>
      a.nickname.localeCompare(b.nickname, "ko"),
    ),
  };
}

class RoomStore {
  private rooms = new Map<string, RoomRecord>();
  private socketToPeer = new Map<string, { roomId: string; peerId: string }>();

  private getOrCreate(roomId: string): RoomRecord {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = {
        roomId,
        hostPeerId: null,
        allCallActive: false,
        allCallByPeerId: null,
        peers: new Map(),
      };
      this.rooms.set(roomId, room);
    }
    return room;
  }

  roomCount(): number {
    return this.rooms.size;
  }

  peerCount(): number {
    let n = 0;
    for (const room of this.rooms.values()) n += room.peers.size;
    return n;
  }

  getBySocket(socketId: string): { room: RoomRecord; peer: RoomParticipant } | undefined {
    const ref = this.socketToPeer.get(socketId);
    if (!ref) return undefined;
    const room = this.rooms.get(ref.roomId);
    const peer = room?.peers.get(ref.peerId);
    if (!room || !peer) return undefined;
    return { room, peer };
  }

  getPeer(roomId: string, peerId: string): RoomParticipant | undefined {
    return this.rooms.get(roomId)?.peers.get(peerId);
  }

  join(
    socketId: string,
    roomId: string,
    nickname: string,
    role: IntercomRole,
    channel: ChannelId,
    preferredPeerId?: string,
  ): { peer: RoomParticipant; room: RoomState; replacedSocketId?: string } {
    const existing = this.getBySocket(socketId);
    if (existing) {
      this.leave(socketId);
    }

    const room = this.getOrCreate(roomId.trim());
    const peerId = (preferredPeerId || "").trim() || randomUUID();

    let replacedSocketId: string | undefined;
    const prev = room.peers.get(peerId);
    if (prev && prev.socketId !== socketId) {
      replacedSocketId = prev.socketId;
      this.socketToPeer.delete(prev.socketId);
    }

    const defaultAccess: VoiceAccess = isCrewRole(role) ? "voice" : "caption";
    const peer: RoomParticipant = {
      peerId,
      socketId,
      nickname: nickname.trim(),
      role,
      channel,
      muted: false,
      tally: prev?.tally || "none",
      joinedAt: prev?.joinedAt || new Date().toISOString(),
      isHost: false,
      transmitTarget: prev?.transmitTarget || "all",
      voiceAccess: isCrewRole(role)
        ? "voice"
        : prev?.role === role
          ? prev.voiceAccess || defaultAccess
          : defaultAccess,
    };

    room.peers.set(peerId, peer);
    this.socketToPeer.set(socketId, { roomId: room.roomId, peerId });
    refreshHostFlags(room);

    return { peer: room.peers.get(peerId)!, room: toState(room), replacedSocketId };
  }

  leave(socketId: string): { peer: RoomParticipant; room: RoomState } | undefined {
    const ref = this.socketToPeer.get(socketId);
    if (!ref) return undefined;
    const room = this.rooms.get(ref.roomId);
    if (!room) {
      this.socketToPeer.delete(socketId);
      return undefined;
    }
    const peer = room.peers.get(ref.peerId);
    this.socketToPeer.delete(socketId);
    if (!peer) return undefined;

    room.peers.delete(peer.peerId);
    if (room.allCallByPeerId === peer.peerId) {
      room.allCallActive = false;
      room.allCallByPeerId = null;
    }
    voiceQueue.peerLeft(room.roomId, peer.peerId);
    refreshHostFlags(room);

    const state = toState(room);
    if (room.peers.size === 0) {
      voiceQueue.clearRoom(room.roomId);
      this.rooms.delete(room.roomId);
    }
    return { peer, room: state };
  }

  setChannel(socketId: string, channel: ChannelId): RoomParticipant | undefined {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return undefined;
    ctx.peer.channel = channel;
    return ctx.peer;
  }

  setMuted(socketId: string, muted: boolean): RoomParticipant | undefined {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return undefined;
    ctx.peer.muted = muted;
    return ctx.peer;
  }

  setTransmitTarget(
    socketId: string,
    target: TransmitTarget,
  ): RoomParticipant | { error: string } {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return { error: "not_in_room" };
    if (!canSetTransmitTarget(ctx.peer.role)) return { error: "forbidden" };
    ctx.peer.transmitTarget = target;
    return ctx.peer;
  }

  setVoiceAccess(
    socketId: string,
    targetPeerId: string,
    access: VoiceAccess,
  ): { actor: RoomParticipant; target: RoomParticipant } | { error: string } {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return { error: "not_in_room" };
    if (!canSetVoiceAccess(ctx.peer.role)) return { error: "forbidden" };
    const target = ctx.room.peers.get(targetPeerId);
    if (!target) return { error: "missing_peer" };
    if (isCrewRole(target.role)) {
      // 감독 그룹은 항상 음성
      target.voiceAccess = "voice";
      return { actor: ctx.peer, target };
    }
    target.voiceAccess = access;
    return { actor: ctx.peer, target };
  }

  /** 총괄 송신 대상에 맞는 다른 피어 소켓 ID 목록 (자막·상용구) */
  reachableSocketIds(socketId: string): string[] {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return [];
    const out: string[] = [];
    for (const peer of ctx.room.peers.values()) {
      if (peer.peerId === ctx.peer.peerId) continue;
      if (!matchesTransmitTarget(ctx.peer, peer.role, ctx.room.allCallActive)) continue;
      out.push(peer.socketId);
    }
    return out;
  }

  /**
   * 음성 클립/라이브 청취 대상.
   * 감독끼리 기본 + 게스트는 voiceAccess=voice 일 때만.
   * 채널·총괄 송신 대상도 적용.
   */
  voiceReachableSocketIds(fromPeerId: string, roomId: string): string[] {
    const room = this.rooms.get(roomId);
    if (!room) return [];
    const sender = room.peers.get(fromPeerId);
    if (!sender) return [];
    const out: string[] = [];
    for (const peer of room.peers.values()) {
      if (peer.peerId === sender.peerId) continue;
      if (!canReceiveVoice(sender, peer)) continue;
      if (!matchesTransmitTarget(sender, peer.role, room.allCallActive)) continue;
      if (!room.allCallActive) {
        if (
          sender.channel !== "ALL" &&
          peer.channel !== "ALL" &&
          sender.channel !== peer.channel
        ) {
          continue;
        }
      }
      out.push(peer.socketId);
    }
    return out;
  }

  setTally(
    socketId: string,
    targetPeerId: string,
    tally: TallyState,
  ): { actor: RoomParticipant; target: RoomParticipant } | { error: string } {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return { error: "not_in_room" };
    if (!canControlTally(ctx.peer.role)) {
      return { error: "forbidden" };
    }
    const target = ctx.room.peers.get(targetPeerId);
    if (!target) return { error: "missing_peer" };
    target.tally = tally;
    return { actor: ctx.peer, target };
  }

  startAllCall(socketId: string): { peer: RoomParticipant; room: RoomState } | { error: string } {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return { error: "not_in_room" };
    if (!canControlAllCall(ctx.peer.role)) return { error: "forbidden" };
    ctx.room.allCallActive = true;
    ctx.room.allCallByPeerId = ctx.peer.peerId;
    return { peer: ctx.peer, room: toState(ctx.room) };
  }

  stopAllCall(socketId: string): { peer: RoomParticipant; room: RoomState } | { error: string } {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return { error: "not_in_room" };
    if (!canControlAllCall(ctx.peer.role)) return { error: "forbidden" };
    ctx.room.allCallActive = false;
    ctx.room.allCallByPeerId = null;
    return { peer: ctx.peer, room: toState(ctx.room) };
  }

  stateOf(roomId: string): RoomState | undefined {
    const room = this.rooms.get(roomId);
    return room ? toState(room) : undefined;
  }
}

export const rooms = new RoomStore();
