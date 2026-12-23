import { randomUUID } from "node:crypto";
import {
  CHANNEL_BY_MID_SLOT,
  canControlAllCall,
  canControlTally,
  canReceiveVoice,
  canSetTransmitTarget,
  canSetVoiceAccess,
  isCrewRole,
  isOpsRole,
  isRoleAllowed,
  matchesBranchVoice,
  matchesTransmitTarget,
  normalizeBranchPath,
  type ChannelId,
  type IntercomRole,
  type RoomParticipant,
  type RoomState,
  type TallyState,
  type ConnectionFlags,
  type IntercomClientSource,
  type TransmitTarget,
  type VoiceAccess,
} from "@intercom/types";
import { getConnectionFlags } from "./connections";
import { config } from "./config";
import { voiceQueue } from "./voiceQueue";

interface RoomRecord {
  roomId: string;
  hostPeerId: string | null;
  allCallActive: boolean;
  allCallByPeerId: string | null;
  peers: Map<string, RoomParticipant>;
  /** 참가자별 연결 이름표. 방송 목록에는 넣지 않음 */
  sources: Map<string, IntercomClientSource | null>;
}

function pickHost(peers: Map<string, RoomParticipant>): string | null {
  const list = [...peers.values()];
  if (list.length === 0) return null;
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
    connections: getConnectionFlags(room.roomId),
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function countRole(room: RoomRecord, role: IntercomRole, exceptPeerId?: string): number {
  let n = 0;
  for (const p of room.peers.values()) {
    if (exceptPeerId && p.peerId === exceptPeerId) continue;
    if (p.role === role) n += 1;
  }
  return n;
}

function occupiedPaths(
  room: RoomRecord,
  role: IntercomRole,
  prefix: string,
  exceptPeerId?: string,
): Set<string> {
  const set = new Set<string>();
  for (const p of room.peers.values()) {
    if (exceptPeerId && p.peerId === exceptPeerId) continue;
    if (p.role !== role) continue;
    if (!prefix || p.branchPath === prefix || p.branchPath.startsWith(`${prefix}.`)) {
      set.add(p.branchPath);
    }
  }
  return set;
}

type BranchAssign =
  | { ok: true; branchPath: string; parentPeerId: string | null; channel: ChannelId }
  | { ok: false; code: string; message: string };

/**
 * enterprise roleTree 일 때 가지·정원 배정.
 * general(플래그 off)이면 경로 없이 통과.
 */
function assignBranch(
  room: RoomRecord,
  role: IntercomRole,
  channel: ChannelId,
  preferredPath: string,
  preferredParentId: string | undefined,
  exceptPeerId?: string,
): BranchAssign {
  const flags = config.features;

  if (!isRoleAllowed(role, flags)) {
    if (role === "ops") {
      return {
        ok: false,
        code: "feature_locked",
        message: "상황실은 개별계약(enterprise)에서만 사용할 수 있습니다",
      };
    }
    return {
      ok: false,
      code: "feature_locked",
      message: "역할 트리는 개별계약(enterprise)에서만 사용할 수 있습니다",
    };
  }

  if (!flags.roleTree || !needsTreePath(role)) {
    return { ok: true, branchPath: "", parentPeerId: null, channel };
  }

  const cap = flags.capacity;

  if (role === "lead") {
    if (countRole(room, "lead", exceptPeerId) >= cap.lead) {
      return { ok: false, code: "capacity", message: "총괄은 방당 1명입니다" };
    }
    return { ok: true, branchPath: "", parentPeerId: null, channel: "ALL" };
  }

  if (role === "mid") {
    if (countRole(room, "mid", exceptPeerId) >= cap.mid) {
      return {
        ok: false,
        code: "capacity",
        message: `부서감독은 최대 ${cap.mid}명(음향·영상·조명·무대)입니다`,
      };
    }
    const used = occupiedPaths(room, "mid", "", exceptPeerId);
    let slot = Number(preferredPath.split(".")[0] || 0);
    if (!(slot >= 1 && slot <= cap.mid) || used.has(String(slot))) {
      slot = 0;
      for (let i = 1; i <= cap.mid; i += 1) {
        if (!used.has(String(i))) {
          slot = i;
          break;
        }
      }
    }
    if (!slot) {
      return { ok: false, code: "capacity", message: "부서감독 슬롯이 가득 찼습니다" };
    }
    const midChannel =
      CHANNEL_BY_MID_SLOT[slot as 1 | 2 | 3 | 4] || channel || "ALL";
    return {
      ok: true,
      branchPath: String(slot),
      parentPeerId: null,
      channel: midChannel,
    };
  }

  if (role === "team") {
    const parent =
      (preferredParentId && room.peers.get(preferredParentId)) ||
      findMidForPath(room, preferredPath);
    if (!parent || parent.role !== "mid") {
      return {
        ok: false,
        code: "bad_parent",
        message: "팀장은 부서감독(부모)을 지정해야 합니다",
      };
    }
    const midPath = parent.branchPath;
    const taken = new Set<number>();
    for (const p of room.peers.values()) {
      if (exceptPeerId && p.peerId === exceptPeerId) continue;
      if (p.role !== "team") continue;
      if (!p.branchPath.startsWith(`${midPath}.`)) continue;
      const n = Number(p.branchPath.split(".")[1]);
      if (n > 0) taken.add(n);
    }
    if (taken.size >= cap.teamPerMid) {
      return {
        ok: false,
        code: "capacity",
        message: `이 중간 아래 팀장은 최대 ${cap.teamPerMid}명입니다`,
      };
    }
    let teamSlot = Number(preferredPath.split(".")[1] || 0);
    if (!(teamSlot >= 1 && teamSlot <= cap.teamPerMid) || taken.has(teamSlot)) {
      teamSlot = 0;
      for (let i = 1; i <= cap.teamPerMid; i += 1) {
        if (!taken.has(i)) {
          teamSlot = i;
          break;
        }
      }
    }
    if (!teamSlot) {
      return { ok: false, code: "capacity", message: "팀장 슬롯이 가득 찼습니다" };
    }
    return {
      ok: true,
      branchPath: `${midPath}.${pad2(teamSlot)}`,
      parentPeerId: parent.peerId,
      channel: parent.channel,
    };
  }

  if (role === "crew") {
    const preferredParent =
      (preferredParentId && room.peers.get(preferredParentId)) || undefined;
    // 공연용: 팀원 → 부서감독(mid) 직속. 레거시: 팀장(team) 아래
    const parent =
      preferredParent &&
      (preferredParent.role === "mid" || preferredParent.role === "team")
        ? preferredParent
        : findTeamForPath(room, preferredPath) ||
          findMidForPath(room, preferredPath);
    if (!parent || (parent.role !== "mid" && parent.role !== "team")) {
      return {
        ok: false,
        code: "bad_parent",
        message: "팀원은 부서감독(또는 레거시 팀장)을 지정해야 합니다",
      };
    }
    const parentPath = parent.branchPath;
    const depth = parent.role === "mid" ? 1 : 2;
    const crewCap = parent.role === "mid" ? cap.crewPerMid : cap.crewPerTeam;
    const taken = new Set<number>();
    for (const p of room.peers.values()) {
      if (exceptPeerId && p.peerId === exceptPeerId) continue;
      if (p.role !== "crew") continue;
      if (!p.branchPath.startsWith(`${parentPath}.`)) continue;
      const n = Number(p.branchPath.split(".")[depth]);
      if (n > 0) taken.add(n);
    }
    if (taken.size >= crewCap) {
      return {
        ok: false,
        code: "capacity",
        message: `이 감독 아래 팀원은 최대 ${crewCap}명입니다`,
      };
    }
    let crewSlot = Number(preferredPath.split(".")[depth] || 0);
    if (!(crewSlot >= 1 && crewSlot <= crewCap) || taken.has(crewSlot)) {
      crewSlot = 0;
      for (let i = 1; i <= crewCap; i += 1) {
        if (!taken.has(i)) {
          crewSlot = i;
          break;
        }
      }
    }
    if (!crewSlot) {
      return { ok: false, code: "capacity", message: "팀원 슬롯이 가득 찼습니다" };
    }
    return {
      ok: true,
      branchPath: `${parentPath}.${pad2(crewSlot)}`,
      parentPeerId: parent.peerId,
      channel: parent.channel,
    };
  }

  return { ok: true, branchPath: "", parentPeerId: null, channel };
}

function needsTreePath(role: IntercomRole): boolean {
  return role === "mid" || role === "team" || role === "crew";
}

function findMidForPath(room: RoomRecord, path: string): RoomParticipant | undefined {
  const mid = normalizeBranchPath(path).split(".")[0];
  if (!mid) return undefined;
  return [...room.peers.values()].find((p) => p.role === "mid" && p.branchPath === mid);
}

function findTeamForPath(room: RoomRecord, path: string): RoomParticipant | undefined {
  const parts = normalizeBranchPath(path).split(".");
  if (parts.length < 2) return undefined;
  const teamPath = `${parts[0]}.${parts[1]}`;
  return [...room.peers.values()].find(
    (p) => p.role === "team" && p.branchPath === teamPath,
  );
}

export type JoinResult =
  | { peer: RoomParticipant; room: RoomState; replacedSocketId?: string }
  | { error: string; message: string };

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
        sources: new Map(),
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

  /** 방에 있는 소켓·이름표. 연결을 끌 때 끊을 대상을 고름 */
  listRoomSockets(roomId: string): Array<{
    socketId: string;
    peerId: string;
    source: IntercomClientSource | null;
  }> {
    const room = this.rooms.get(roomId.trim().toUpperCase());
    if (!room) return [];
    return [...room.peers.values()].map((peer) => ({
      socketId: peer.socketId,
      peerId: peer.peerId,
      source: room.sources.get(peer.peerId) ?? null,
    }));
  }

  roomState(roomId: string): RoomState | undefined {
    const room = this.rooms.get(roomId.trim().toUpperCase());
    return room ? toState(room) : undefined;
  }

  connectionsOf(roomId: string): ConnectionFlags {
    return getConnectionFlags(roomId);
  }

  join(
    socketId: string,
    roomId: string,
    nickname: string,
    role: IntercomRole,
    channel: ChannelId,
    preferredPeerId?: string,
    preferredBranchPath?: string,
    preferredParentPeerId?: string,
    source?: IntercomClientSource | null,
  ): JoinResult {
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

    // lead 정원 (general·enterprise 공통)
    if (role === "lead" && countRole(room, "lead", peerId) >= config.features.capacity.lead) {
      return { error: "capacity", message: "총괄은 방당 1명입니다" };
    }

    const assigned = assignBranch(
      room,
      role,
      channel,
      normalizeBranchPath(preferredBranchPath || prev?.branchPath || ""),
      preferredParentPeerId || prev?.parentPeerId || undefined,
      peerId,
    );
    if (!assigned.ok) {
      return { error: assigned.code, message: assigned.message };
    }

    const defaultAccess: VoiceAccess = isCrewRole(role) ? "voice" : "caption";
    const peer: RoomParticipant = {
      peerId,
      socketId,
      nickname: nickname.trim(),
      role,
      channel: assigned.channel,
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
      branchPath: assigned.branchPath,
      parentPeerId: assigned.parentPeerId,
    };

    room.peers.set(peerId, peer);
    room.sources.set(peerId, source ?? null);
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
    room.sources.delete(peer.peerId);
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
      target.voiceAccess = "voice";
      return { actor: ctx.peer, target };
    }
    target.voiceAccess = access;
    return { actor: ctx.peer, target };
  }

  /**
   * 자막·상용구 도달.
   * - 총괄 송신 대상 + 가지(roleTree)
   * - 상황실(ops): situationRoom 플래그 on 이면 전 대화 미러(필터 무시)
   */
  reachableSocketIds(socketId: string): string[] {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return [];
    const flags = config.features;
    const out: string[] = [];
    const seen = new Set<string>();
    for (const peer of ctx.room.peers.values()) {
      if (peer.peerId === ctx.peer.peerId) continue;
      let allow = false;
      if (
        flags.situationRoom &&
        isOpsRole(peer.role) &&
        matchesTransmitTarget(ctx.peer, peer.role, true)
      ) {
        // 상황실: 전 자막 미러 (송신 대상이 ops만이면 총괄이 ops 제외 시 막힘 → allCall 취급으로 통과)
        allow = true;
      } else if (!matchesTransmitTarget(ctx.peer, peer.role, ctx.room.allCallActive)) {
        allow = false;
      } else if (
        !matchesBranchVoice(ctx.peer, peer, flags.roleTree) &&
        !isOpsRole(peer.role)
      ) {
        allow = false;
      } else {
        allow = true;
      }
      // 상황실은 transmitTarget 과 무관하게 미러 (enterprise)
      if (flags.situationRoom && isOpsRole(peer.role)) allow = true;

      if (!allow) continue;
      if (seen.has(peer.socketId)) continue;
      seen.add(peer.socketId);
      out.push(peer.socketId);
    }
    return out;
  }

  /** 상황실 전용 소켓 — 외부 미러와 동일 소스 */
  opsSocketIds(roomId: string): string[] {
    if (!config.features.situationRoom) return [];
    const room = this.rooms.get(roomId);
    if (!room) return [];
    return [...room.peers.values()]
      .filter((p) => isOpsRole(p.role))
      .map((p) => p.socketId);
  }

  /**
   * 음성 클립/라이브 청취 대상.
   * 가지별 음성(roleTree) + 채널 + 송신 대상.
   */
  voiceReachableSocketIds(fromPeerId: string, roomId: string): string[] {
    const room = this.rooms.get(roomId);
    if (!room) return [];
    const sender = room.peers.get(fromPeerId);
    if (!sender) return [];
    const flags = config.features;
    const out: string[] = [];
    for (const peer of room.peers.values()) {
      if (peer.peerId === sender.peerId) continue;
      if (!canReceiveVoice(sender, peer)) continue;
      if (!matchesTransmitTarget(sender, peer.role, room.allCallActive)) continue;
      if (!matchesBranchVoice(sender, peer, flags.roleTree)) continue;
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
