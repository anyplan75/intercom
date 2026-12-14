/**
 * 스마트인터컴 — 서버·웹이 같이 쓰는 타입·소켓 이벤트 계약
 * server/src/types.ts 는 이 패키지를 그대로 다시 내보냅니다.
 */

/**
 * 현장 역할 그룹
 * - lead(총괄) ← 옛 director·switcher
 * - audio(음향) ← 유지
 * - video(영상) ← 옛 camera
 * - lighting(조명) · floor(진행) ← 신규
 */
export type IntercomRole = "lead" | "audio" | "video" | "lighting" | "floor";

/** 음성 채널 — 역할 그룹에 맞춤 (CAM→VIDEO, STAGE→FLOOR 레거시 허용) */
export type ChannelId = "ALL" | "VIDEO" | "AUDIO" | "LIGHT" | "FLOOR";

/** 탈리(영상 상태): 없음 / 프리뷰 / 프로그램 */
export type TallyState = "none" | "preview" | "program";

/** ICE 연결 배지 */
export type ConnectionBadge = "local" | "relay" | "reconnecting";

/** 자막 크기 */
export type CaptionSize = "sm" | "md" | "lg";

/** 퀵매크로 ID — 현장 인터컴 상용구 */
export type MacroId =
  | "standby"
  | "ready"
  | "on_air"
  | "rehearsal"
  | "rolling"
  | "cut"
  | "hold"
  | "go"
  | "cue_wait"
  | "all_call"
  | "camera"
  | "audio"
  | "level_check"
  | "mic_check"
  | "angle_fix"
  | "quiet"
  | "reset"
  | "clear"
  | "coming"
  | "take"
  | "lights_up"
  | "lights_down"
  | "blackout"
  | "announce"
  | "seats";

export const MACRO_LABELS: Record<MacroId, string> = {
  standby: "대기",
  ready: "준비",
  on_air: "온에어",
  rehearsal: "리허설",
  rolling: "롤링",
  cut: "컷",
  hold: "홀드",
  go: "고",
  cue_wait: "큐 대기",
  all_call: "올콜",
  camera: "카메라",
  audio: "오디오",
  level_check: "레벨 확인",
  mic_check: "마이크 체크",
  angle_fix: "앵글 수정",
  quiet: "조용히",
  reset: "리셋",
  clear: "클리어",
  coming: "갑니다",
  take: "테이크",
  lights_up: "조명 업",
  lights_down: "조명 다운",
  blackout: "암전",
  announce: "안내",
  seats: "착석",
};

/** 모든 역할 공통 상용구 */
export const MACRO_COMMON: readonly MacroId[] = [
  "standby",
  "ready",
  "hold",
  "quiet",
  "clear",
];

/**
 * 역할별 상용구 = 공통 + 역할 전용.
 * 웹·iOS·Android가 이 목록과 동일해야 합니다.
 */
export const MACRO_BY_ROLE: Record<IntercomRole, readonly MacroId[]> = {
  lead: [
    ...MACRO_COMMON,
    "on_air",
    "rehearsal",
    "all_call",
    "go",
    "cue_wait",
    "rolling",
    "cut",
    "take",
    "reset",
    "camera",
    "audio",
    "announce",
  ],
  audio: [
    ...MACRO_COMMON,
    "level_check",
    "mic_check",
    "audio",
    "on_air",
  ],
  video: [
    ...MACRO_COMMON,
    "rolling",
    "cut",
    "angle_fix",
    "coming",
    "take",
    "camera",
  ],
  lighting: [
    ...MACRO_COMMON,
    "lights_up",
    "lights_down",
    "blackout",
    "go",
    "cue_wait",
    "reset",
    "on_air",
  ],
  floor: [
    ...MACRO_COMMON,
    "announce",
    "seats",
    "cue_wait",
    "go",
    "coming",
    "on_air",
    "rehearsal",
  ],
};

/** 입장·역할 변경 시 UI가 쓸 상용구 목록 */
export function macrosForRole(role: IntercomRole): MacroId[] {
  return [...(MACRO_BY_ROLE[role] ?? MACRO_COMMON)];
}

export const ROLE_LABELS: Record<IntercomRole, string> = {
  lead: "총괄",
  audio: "음향",
  video: "영상",
  lighting: "조명",
  floor: "진행",
};

export const CHANNEL_LABELS: Record<ChannelId, string> = {
  ALL: "전체",
  VIDEO: "영상",
  AUDIO: "음향",
  LIGHT: "조명",
  FLOOR: "진행",
};

/** 역할 → 기본 채널 */
export const DEFAULT_CHANNEL_BY_ROLE: Record<IntercomRole, ChannelId> = {
  lead: "ALL",
  audio: "AUDIO",
  video: "VIDEO",
  lighting: "LIGHT",
  floor: "FLOOR",
};

/** 옛 wire → 새 역할 (충돌 없이 정리) */
const ROLE_ALIASES: Record<string, IntercomRole> = {
  lead: "lead",
  audio: "audio",
  video: "video",
  lighting: "lighting",
  floor: "floor",
  director: "lead",
  switcher: "lead",
  camera: "video",
};

const CHANNEL_ALIASES: Record<string, ChannelId> = {
  ALL: "ALL",
  VIDEO: "VIDEO",
  AUDIO: "AUDIO",
  LIGHT: "LIGHT",
  FLOOR: "FLOOR",
  CAM: "VIDEO",
  STAGE: "FLOOR",
};

export function normalizeRole(raw: string | undefined | null): IntercomRole | null {
  if (!raw) return null;
  return ROLE_ALIASES[raw] ?? null;
}

export function normalizeChannel(raw: string | undefined | null): ChannelId | null {
  if (!raw) return null;
  return CHANNEL_ALIASES[raw] ?? null;
}

export function defaultChannelForRole(role: IntercomRole): ChannelId {
  return DEFAULT_CHANNEL_BY_ROLE[role];
}

/** 올콜 제어 — 총괄만 (옛 감독) */
export function canControlAllCall(role: IntercomRole): boolean {
  return role === "lead";
}

/** 탈리 제어 — 총괄 (옛 감독·스위처) */
export function canControlTally(role: IntercomRole): boolean {
  return role === "lead";
}

/** 탈리 대상 — 영상 그룹 (옛 카메라) */
export function isTallyTargetRole(role: IntercomRole): boolean {
  return role === "video";
}

/** 역할 표시 순서 */
export const ROLE_ORDER: readonly IntercomRole[] = [
  "lead",
  "audio",
  "video",
  "lighting",
  "floor",
];

/** 그룹별 색 (자막·모니터 배지) */
export const ROLE_COLORS: Record<IntercomRole, string> = {
  lead: "#E23B3B",
  audio: "#F59E0B",
  video: "#22C55E",
  lighting: "#A78BFA",
  floor: "#3D8BFF",
};

/**
 * 총괄 송신 대상
 * - all: 전체
 * - lead: 총괄만 (옛「감독들만」)
 * - 그 외: 특정 그룹
 */
export type TransmitTarget = "all" | IntercomRole;

export const TRANSMIT_TARGET_LABELS: Record<TransmitTarget, string> = {
  all: "전체",
  lead: "총괄만",
  audio: "음향",
  video: "영상",
  lighting: "조명",
  floor: "진행",
};

export const TRANSMIT_TARGET_ORDER: readonly TransmitTarget[] = [
  "all",
  "lead",
  "audio",
  "video",
  "lighting",
  "floor",
];

export function canSetTransmitTarget(role: IntercomRole): boolean {
  return role === "lead";
}

export function normalizeTransmitTarget(
  raw: string | undefined | null,
): TransmitTarget | null {
  if (!raw) return null;
  if (raw === "all") return "all";
  return normalizeRole(raw);
}

/**
 * 총괄 송신 대상에 수신자가 포함되는지.
 * 올콜이면 전원. 총괄이 아니면 대상 제한 없음(채널 규칙이 따로 적용).
 */
export function matchesTransmitTarget(
  sender: Pick<RoomParticipant, "role" | "transmitTarget">,
  receiverRole: IntercomRole,
  allCallActive: boolean,
): boolean {
  if (allCallActive) return true;
  if (sender.role !== "lead") return true;
  const target = sender.transmitTarget ?? "all";
  if (target === "all") return true;
  return receiverRole === target;
}

/** WebRTC ICE 서버 한 줄 */
export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** GET /api/ice-config 응답 */
export interface IceConfigResponse {
  iceServers: IceServer[];
  /** TURN 자격 만료 시각(Unix 초). STUN만이면 없음 */
  expiresAt?: number;
}

/** GET /health 응답 */
export interface HealthResponse {
  ok: true;
  service: "intercom-server";
  version: string;
  uptimeSec: number;
  onlineDevices: number;
  roomCount: number;
}

/** 방에 있는 참가자 */
export interface RoomParticipant {
  peerId: string;
  socketId: string;
  nickname: string;
  role: IntercomRole;
  channel: ChannelId;
  muted: boolean;
  tally: TallyState;
  joinedAt: string;
  /** 이 피어가 룸 호스트(첫 입장 또는 총괄 우선)이면 true */
  isHost: boolean;
  /**
   * 총괄 송신 대상 (기본 all).
   * 총괄이 아니면 보통 all이며 라우팅에 쓰이지 않음.
   */
  transmitTarget: TransmitTarget;
}

export interface RoomState {
  roomId: string;
  hostPeerId: string | null;
  allCallActive: boolean;
  participants: RoomParticipant[];
}

/** Socket.IO: 서버 → 클라 */
export const ServerEvents = {
  roomState: "room:state",
  peerJoined: "peer:joined",
  peerLeft: "peer:left",
  peerUpdated: "peer:updated",
  hostChanged: "host:changed",
  allCallStarted: "all-call:started",
  allCallStopped: "all-call:stopped",
  captionText: "caption:text",
  macro: "macro:event",
  callPing: "call:ping",
  signalOffer: "signal:offer",
  signalAnswer: "signal:answer",
  signalIce: "signal:ice",
  error: "error",
} as const;

/** Socket.IO: 클라 → 서버 */
export const ClientEvents = {
  roomJoin: "room:join",
  roomLeave: "room:leave",
  channelSet: "channel:set",
  muteSet: "mute:set",
  tallySet: "tally:set",
  allCallStart: "all-call:start",
  allCallStop: "all-call:stop",
  captionText: "caption:text",
  macroSend: "macro:send",
  transmitTargetSet: "transmit-target:set",
  callPing: "call:ping",
  signalOffer: "signal:offer",
  signalAnswer: "signal:answer",
  signalIce: "signal:ice",
} as const;

export type ServerEventName = (typeof ServerEvents)[keyof typeof ServerEvents];
export type ClientEventName = (typeof ClientEvents)[keyof typeof ClientEvents];

export interface RoomJoinPayload {
  roomId: string;
  nickname: string;
  role: IntercomRole;
  channel: ChannelId;
  /** 클라이언트가 유지하는 안정 peerId (재연결용). 없으면 서버가 발급 */
  peerId?: string;
}

export interface ChannelSetPayload {
  channel: ChannelId;
}

export interface MuteSetPayload {
  muted: boolean;
}

export interface TallySetPayload {
  targetPeerId: string;
  tally: TallyState;
}

export interface CaptionTextPayload {
  text: string;
  interim: boolean;
}

export interface MacroSendPayload {
  macroId: MacroId;
}

export interface TransmitTargetSetPayload {
  target: TransmitTarget;
}

export interface CallPingPayload {
  toPeerId: string;
}

export interface SignalOfferPayload {
  toPeerId: string;
  sdp: string;
}

export interface SignalAnswerPayload {
  toPeerId: string;
  sdp: string;
}

/** 브라우저 RTCIceCandidateInit 과 동일한 최소 형태 */
export interface RTCIceCandidateInit {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export interface SignalIcePayload {
  toPeerId: string;
  candidate: RTCIceCandidateInit | null;
}

export interface SocketErrorPayload {
  code: string;
  message: string;
}

export interface RoomJoinAck {
  ok: true;
  self: RoomParticipant;
  room: RoomState;
}

export interface OkAck {
  ok: true;
}

export interface FailAck {
  ok: false;
  code: string;
  message: string;
}

export type Ack<T> = T | FailAck;

/** 서버가 피어에게 넘기는 캡션 이벤트 */
export interface CaptionBroadcast {
  fromPeerId: string;
  nickname: string;
  role: IntercomRole;
  text: string;
  interim: boolean;
  at: string;
}

export interface MacroBroadcast {
  fromPeerId: string;
  nickname: string;
  role: IntercomRole;
  macroId: MacroId;
  label: string;
  at: string;
}

export interface CallPingBroadcast {
  fromPeerId: string;
  nickname: string;
  at: string;
}

export interface SignalOfferBroadcast {
  fromPeerId: string;
  sdp: string;
}

export interface SignalAnswerBroadcast {
  fromPeerId: string;
  sdp: string;
}

export interface SignalIceBroadcast {
  fromPeerId: string;
  candidate: RTCIceCandidateInit | null;
}

export interface PeerJoinedBroadcast {
  peer: RoomParticipant;
  room: RoomState;
}

export interface PeerLeftBroadcast {
  peerId: string;
  room: RoomState;
}

export interface PeerUpdatedBroadcast {
  peer: RoomParticipant;
}

export interface HostChangedBroadcast {
  hostPeerId: string | null;
  room: RoomState;
}

export interface AllCallBroadcast {
  byPeerId: string;
  nickname: string;
  room: RoomState;
}
