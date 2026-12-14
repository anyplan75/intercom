/**
 * 스마트인터컴 — 서버·클라이언트가 같이 쓰는 타입
 * (웹·앱 본구현은 2단계. 지금은 시그널링 서버용 계약만 고정)
 */

/** 기기 역할: 호출하는 쪽 / 받는 쪽 / 둘 다 */
export type DeviceRole = "caller" | "callee" | "both";

/** 온라인으로 등록된 기기 */
export interface DeviceInfo {
  deviceId: string;
  displayName: string;
  role: DeviceRole;
  socketId: string;
  connectedAt: string;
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
}

/** 통화(세션) 상태 */
export type CallState = "ringing" | "active" | "ended";

export interface CallSession {
  callId: string;
  fromDeviceId: string;
  toDeviceId: string;
  state: CallState;
  createdAt: string;
}

/** Socket.IO: 서버 → 클라 이벤트 이름 */
export const ServerEvents = {
  deviceList: "device:list",
  deviceJoined: "device:joined",
  deviceLeft: "device:left",
  callIncoming: "call:incoming",
  callAccepted: "call:accepted",
  callRejected: "call:rejected",
  callEnded: "call:ended",
  signalOffer: "signal:offer",
  signalAnswer: "signal:answer",
  signalIce: "signal:ice",
  error: "error",
} as const;

/** Socket.IO: 클라 → 서버 이벤트 이름 */
export const ClientEvents = {
  register: "device:register",
  listDevices: "device:list-request",
  callInvite: "call:invite",
  callAccept: "call:accept",
  callReject: "call:reject",
  callEnd: "call:end",
  signalOffer: "signal:offer",
  signalAnswer: "signal:answer",
  signalIce: "signal:ice",
} as const;

export type ServerEventName = (typeof ServerEvents)[keyof typeof ServerEvents];
export type ClientEventName = (typeof ClientEvents)[keyof typeof ClientEvents];

export interface DeviceRegisterPayload {
  deviceId: string;
  displayName: string;
  role?: DeviceRole;
}

export interface CallInvitePayload {
  toDeviceId: string;
  callId?: string;
}

export interface CallIdPayload {
  callId: string;
}

export interface SignalOfferPayload {
  callId: string;
  sdp: string;
}

export interface SignalAnswerPayload {
  callId: string;
  sdp: string;
}

export interface SignalIcePayload {
  callId: string;
  candidate: RTCIceCandidateInit | null;
}

/** 브라우저 RTCIceCandidateInit 과 동일한 최소 형태(노드에도 쓰려고 복제) */
export interface RTCIceCandidateInit {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export interface SocketErrorPayload {
  code: string;
  message: string;
}

/** 등록 성공 ack */
export interface RegisterAck {
  ok: true;
  device: DeviceInfo;
  devices: DeviceInfo[];
}

export interface CallInviteAck {
  ok: true;
  call: CallSession;
}
