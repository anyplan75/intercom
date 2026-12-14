/**
 * 스마트인터컴 — 서버·웹이 같이 쓰는 타입·소켓 이벤트 계약
 * server/src/types.ts 는 이 패키지를 그대로 다시 내보냅니다.
 */

/** 현장 역할 */
export type IntercomRole = "director" | "switcher" | "camera" | "audio";

/** 음성 채널 */
export type ChannelId = "ALL" | "CAM" | "STAGE";

/** 탈리(카메라 상태): 없음 / 프리뷰 / 프로그램 */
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
  | "take";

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
  director: [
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
  ],
  switcher: [
    ...MACRO_COMMON,
    "on_air",
    "rolling",
    "cut",
    "take",
    "go",
    "cue_wait",
    "reset",
    "camera",
  ],
  camera: [
    ...MACRO_COMMON,
    "rolling",
    "cut",
    "angle_fix",
    "coming",
    "take",
    "camera",
  ],
  audio: [
    ...MACRO_COMMON,
    "level_check",
    "mic_check",
    "audio",
    "on_air",
  ],
};

/** 입장·역할 변경 시 UI가 쓸 상용구 목록 */
export function macrosForRole(role: IntercomRole): MacroId[] {
  return [...(MACRO_BY_ROLE[role] ?? MACRO_COMMON)];
}

export const ROLE_LABELS: Record<IntercomRole, string> = {
  director: "감독",
  switcher: "스위처",
  camera: "카메라",
  audio: "음향",
};

export const CHANNEL_LABELS: Record<ChannelId, string> = {
  ALL: "ALL",
  CAM: "CAM",
  STAGE: "STAGE",
};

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
  /** 이 피어가 룸 호스트(첫 입장 또는 감독 우선)이면 true */
  isHost: boolean;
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
  text: string;
  interim: boolean;
  at: string;
}

export interface MacroBroadcast {
  fromPeerId: string;
  nickname: string;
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
