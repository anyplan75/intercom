/**
 * 스마트인터컴 — 서버·웹이 같이 쓰는 타입·소켓 이벤트 계약
 * server/src/types.ts 는 이 패키지를 그대로 다시 내보냅니다.
 */

/**
 * 역할 트리 (정원)
 * 총괄 1 → 중간 3 → 팀장 각 10 → 대원 각 5
 * + 상황실(ops): 전 가지 자막 미러(음성 기본 없음)
 * + 게스트: 기본 자막만
 *
 * 레거시 wire: audio/video/lighting→mid, floor→team, camera→crew,
 * director/switcher→lead, observer→guest
 */
export type IntercomRole = "lead" | "mid" | "team" | "crew" | "ops" | "guest";

/** 트리 정원 (개별계약·enterprise 기본값) */
export const TREE_CAPACITY_ENTERPRISE = {
  lead: 1,
  mid: 3,
  teamPerMid: 10,
  crewPerTeam: 5,
} as const;

/** 일반(소규모) — 트리 슬롯 사실상 잠금(중간 0) */
export const TREE_CAPACITY_GENERAL = {
  lead: 1,
  mid: 0,
  teamPerMid: 0,
  crewPerTeam: 0,
} as const;

/** @deprecated TREE_CAPACITY_ENTERPRISE 별칭 */
export const TREE_CAPACITY = TREE_CAPACITY_ENTERPRISE;

/**
 * 계약 티어
 * - general: 소규모 기본. 가지 트리·상황실 잠금 (다른 프로젝트 콘솔/과금 연계 전제)
 * - enterprise: 개별계약. 총괄1→중간3→각10→각5 + 상황실 자막 미러
 */
export type ContractTier = "general" | "enterprise";

export interface TreeCapacity {
  lead: number;
  mid: number;
  teamPerMid: number;
  crewPerTeam: number;
}

/** 런타임 기능 스위치 — 서버 env → GET /api/features, 클라 동기 */
export interface IntercomFeatureFlags {
  tier: ContractTier;
  /** 가지별 음성·트리 정원·branchPath */
  roleTree: boolean;
  /** 상황실(ops) 입장 + 전 대화 자막 미러 */
  situationRoom: boolean;
  capacity: TreeCapacity;
}

export const FEATURE_FLAGS_GENERAL: IntercomFeatureFlags = {
  tier: "general",
  roleTree: false,
  situationRoom: false,
  capacity: { ...TREE_CAPACITY_GENERAL },
};

export const FEATURE_FLAGS_ENTERPRISE: IntercomFeatureFlags = {
  tier: "enterprise",
  roleTree: true,
  situationRoom: true,
  capacity: { ...TREE_CAPACITY_ENTERPRISE },
};

export function featureFlagsForTier(tier: ContractTier): IntercomFeatureFlags {
  return tier === "enterprise" ? FEATURE_FLAGS_ENTERPRISE : FEATURE_FLAGS_GENERAL;
}

/** env 문자열 → 티어 (기본 general) */
export function parseContractTier(raw: string | undefined | null): ContractTier {
  const v = (raw || "").trim().toLowerCase();
  if (v === "enterprise" || v === "contract" || v === "pro") return "enterprise";
  return "general";
}

/**
 * 이 역할이 현재 플래그에서 입장 가능한지
 * - general: lead · crew · guest (소규모)
 * - enterprise(+roleTree): mid · team 추가
 * - situationRoom: ops(상황실) 추가
 */
export function isRoleAllowed(
  role: IntercomRole,
  flags: Pick<IntercomFeatureFlags, "roleTree" | "situationRoom">,
): boolean {
  if (role === "ops") return flags.situationRoom;
  if (role === "mid" || role === "team") return flags.roleTree;
  return true; // lead, crew, guest
}

/** 입장 UI에 보여줄 역할 (플래그 반영) */
export function joinableRoles(
  flags: Pick<IntercomFeatureFlags, "roleTree" | "situationRoom">,
): IntercomRole[] {
  const order: IntercomRole[] = ["lead", "mid", "team", "crew", "ops", "guest"];
  return order.filter((r) => isRoleAllowed(r, flags));
}

/**
 * 일반 티어에서 레거시·트리 역할을 소규모 역할로 접기.
 * audio/video/lighting→mid 별칭이 general 에서도 입장되게 crew 로 내린다.
 */
export function coerceRoleForFeatures(
  role: IntercomRole,
  flags: Pick<IntercomFeatureFlags, "roleTree" | "situationRoom">,
): IntercomRole | null {
  if (isRoleAllowed(role, flags)) return role;
  if (!flags.roleTree && (role === "mid" || role === "team")) return "crew";
  return null;
}

/** 가지 음성·기본 마이크가 있는 역할 (상황실·게스트 제외) */
export const TREE_VOICE_ROLES: readonly IntercomRole[] = [
  "lead",
  "mid",
  "team",
  "crew",
];

/** @deprecated TREE_VOICE_ROLES 와 동일 의미로 유지 */
export const CREW_ROLES = TREE_VOICE_ROLES;

export function isTreeVoiceRole(role: IntercomRole): boolean {
  return (
    role === "lead" || role === "mid" || role === "team" || role === "crew"
  );
}

/** 기본 음성 권한 있는 역할 (옛 isCrewRole) */
export function isCrewRole(role: IntercomRole): boolean {
  return isTreeVoiceRole(role);
}

export function isOpsRole(role: IntercomRole): boolean {
  return role === "ops";
}

/** 가지 경로가 필요한 역할 */
export function needsBranchPath(role: IntercomRole): boolean {
  return role === "mid" || role === "team" || role === "crew";
}

/**
 * 게스트 청취/발화 권한 (총괄이 설정)
 * - voice: 음성+자막
 * - caption: 자막만
 * 감독 역할은 항상 voice로 취급
 */
export type VoiceAccess = "voice" | "caption";

/** 로컬 녹음 클립 길이 상한(ms). 5~10초 권장 범위의 기본 8초 */
export const VOICE_CLIP_MAX_MS = 8000;
export const VOICE_CLIP_MIN_MS = 400;
export const VOICE_QUEUE_MAX = 30;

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

/**
 * 역할별 핵심 상용구 — **서버 권위** (`GET /api/presets/macros`).
 * 클라이언트 번들에서는 쓰지 말고, 오프라인 폴백만 `OFFLINE_FALLBACK_MACROS` 를 쓴다.
 */
export const MACRO_BY_ROLE: Record<IntercomRole, readonly MacroId[]> = {
  /** 총괄: 큐·온에어·홀드·컷·올콜 */
  lead: ["standby", "on_air", "go", "hold", "cut", "all_call"],
  /** 중간: 대기·고·홀드·조용히 */
  mid: ["standby", "go", "hold", "quiet"],
  /** 팀장: 롤링·컷·고·홀드 */
  team: ["rolling", "cut", "go", "hold"],
  /** 대원: 준비·갑니다·홀드·고 */
  crew: ["ready", "coming", "hold", "go"],
  /** 상황실: 모니터 전용(상용구 없음) */
  ops: [],
  /** 게스트: 상용구 없음 */
  guest: [],
};

/** @deprecated 역할별 목록만 사용. 빈 배열 유지(구코드 호환) */
export const MACRO_COMMON: readonly MacroId[] = [];

/**
 * 오프라인·캐시 만료 시 UI 최소 폴백 (서버 프리셋이 권위).
 * 클라이언트는 이 목록만 내장하고 전체 MACRO_BY_ROLE 은 서버에서 받는다.
 */
export const OFFLINE_FALLBACK_MACROS: readonly { id: MacroId; label: string }[] = [
  { id: "standby", label: "대기" },
  { id: "go", label: "고" },
  { id: "hold", label: "홀드" },
  { id: "cut", label: "컷" },
];

/** 입장·역할 변경 시 UI가 쓸 상용구 목록 (서버 미응답 시 폴백용 id만) */
export function macrosForRole(role: IntercomRole): MacroId[] {
  return [...(MACRO_BY_ROLE[role] ?? MACRO_COMMON)];
}

export const ROLE_LABELS: Record<IntercomRole, string> = {
  lead: "총괄",
  mid: "중간",
  team: "팀장",
  crew: "대원",
  ops: "상황실",
  guest: "게스트",
};

export const CHANNEL_LABELS: Record<ChannelId, string> = {
  ALL: "전체",
  VIDEO: "가지2",
  AUDIO: "가지1",
  LIGHT: "가지3",
  FLOOR: "예비",
};

/** 역할 → 기본 채널 (가지는 branchPath로 구분, 채널은 보조) */
export const DEFAULT_CHANNEL_BY_ROLE: Record<IntercomRole, ChannelId> = {
  lead: "ALL",
  mid: "ALL",
  team: "ALL",
  crew: "ALL",
  ops: "ALL",
  guest: "ALL",
};

/** mid 슬롯(1~3) → 표시용 채널 색 */
export const CHANNEL_BY_MID_SLOT: Record<1 | 2 | 3, ChannelId> = {
  1: "AUDIO",
  2: "VIDEO",
  3: "LIGHT",
};

/** wire → 새 역할 */
const ROLE_ALIASES: Record<string, IntercomRole> = {
  lead: "lead",
  mid: "mid",
  team: "team",
  crew: "crew",
  ops: "ops",
  guest: "guest",
  director: "lead",
  switcher: "lead",
  commander: "lead",
  supervisor: "mid",
  member: "crew",
  situation: "ops",
  /** 옛 부서 역할 → 트리 */
  audio: "mid",
  video: "mid",
  lighting: "mid",
  floor: "team",
  camera: "crew",
  observer: "guest",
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

/** 탈리 대상 — 대원(옛 카메라/영상) */
export function isTallyTargetRole(role: IntercomRole): boolean {
  return role === "crew";
}

/** 역할 표시 순서 */
export const ROLE_ORDER: readonly IntercomRole[] = [
  "lead",
  "mid",
  "team",
  "crew",
  "ops",
  "guest",
];

/** 그룹별 색 (자막·모니터 배지) */
export const ROLE_COLORS: Record<IntercomRole, string> = {
  lead: "#E23B3B",
  mid: "#F59E0B",
  team: "#22C55E",
  crew: "#3D8BFF",
  ops: "#A78BFA",
  guest: "#94A3B8",
};

/**
 * 총괄 송신 대상
 * - all: 전체
 * - lead/mid/team/crew/ops/guest: 해당 역할만
 */
export type TransmitTarget = "all" | IntercomRole;

export const TRANSMIT_TARGET_LABELS: Record<TransmitTarget, string> = {
  all: "전체",
  lead: "총괄만",
  mid: "중간",
  team: "팀장",
  crew: "대원",
  ops: "상황실",
  guest: "게스트",
};

export const TRANSMIT_TARGET_ORDER: readonly TransmitTarget[] = [
  "all",
  "lead",
  "mid",
  "team",
  "crew",
  "ops",
  "guest",
];

export function canSetTransmitTarget(role: IntercomRole): boolean {
  return role === "lead";
}

/** 게스트 음성권한 설정 — 총괄만 */
export function canSetVoiceAccess(role: IntercomRole): boolean {
  return role === "lead";
}

export function normalizeVoiceAccess(
  raw: string | undefined | null,
): VoiceAccess | null {
  if (raw === "voice" || raw === "caption") return raw;
  return null;
}

/** 이 피어가 음성 큐에 올릴 수 있는지 */
export function canEnqueueVoice(
  peer: Pick<RoomParticipant, "role" | "voiceAccess" | "muted">,
): boolean {
  if (peer.muted) return false;
  if (isCrewRole(peer.role)) return true;
  return (peer.voiceAccess ?? "caption") === "voice";
}

/** 수신자가 발신자 음성을 들을 수 있는지(채널·송신대상·가지 이전 단계) */
export function canReceiveVoice(
  sender: Pick<RoomParticipant, "role" | "voiceAccess">,
  receiver: Pick<RoomParticipant, "role" | "voiceAccess">,
): boolean {
  // 상황실은 기본 자막만 (개별계약에서도 음성은 별도 voiceAccess)
  if (isOpsRole(receiver.role) && (receiver.voiceAccess ?? "caption") !== "voice") {
    return false;
  }
  if (isOpsRole(sender.role) && (sender.voiceAccess ?? "caption") !== "voice") {
    return false;
  }
  const senderOk =
    isCrewRole(sender.role) || (sender.voiceAccess ?? "caption") === "voice";
  if (!senderOk) return false;
  if (isCrewRole(receiver.role)) return true;
  return (receiver.voiceAccess ?? "caption") === "voice";
}

/** branchPath 정규화: "1", "1.07", "1.07.03" */
export function normalizeBranchPath(raw: string | undefined | null): string {
  if (!raw) return "";
  const parts = raw
    .trim()
    .split(".")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => String(Number.parseInt(p, 10)))
    .filter((p) => p !== "NaN" && Number(p) > 0);
  return parts.join(".");
}

export function branchMidSlot(path: string): number | null {
  const n = Number(path.split(".")[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * 가지별 음성: 같은 조상·자손이면 공유.
 * 총괄은 전 가지. 상황실·게스트는 이 함수 밖에서 처리.
 */
export function sharesBranchPath(a: string, b: string): boolean {
  if (!a || !b) return false;
  return a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);
}

/**
 * 가지 음성 매칭 (roleTree 플래그 on 일 때).
 * lead↔전원, mid/team/crew는 경로 공유, ops는 false.
 */
export function matchesBranchVoice(
  sender: Pick<RoomParticipant, "role" | "branchPath">,
  receiver: Pick<RoomParticipant, "role" | "branchPath">,
  roleTreeEnabled: boolean,
): boolean {
  if (!roleTreeEnabled) return true;
  if (sender.role === "lead" || receiver.role === "lead") return true;
  if (sender.role === "ops" || receiver.role === "ops") return false;
  if (sender.role === "guest" || receiver.role === "guest") return true;
  return sharesBranchPath(sender.branchPath || "", receiver.branchPath || "");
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
  /**
   * 음성 권한. 트리 음성 역할은 항상 voice.
   * 게스트·상황실 기본 caption. 총괄이 voice로 올리면 음성+자막.
   */
  voiceAccess: VoiceAccess;
  /**
   * 가지 경로. lead/ops/guest는 "".
   * mid="1"…"3", team="1.07", crew="1.07.03" (enterprise roleTree)
   */
  branchPath: string;
  /** 직속 상위 peerId (없으면 null) */
  parentPeerId: string | null;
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
  /** 방 음성 큐 상태(대기 목록·재생 중) */
  voiceQueueState: "voice-queue:state",
  /** 슬롯 획득 — 발신자가 WebRTC로 클립 송출 시작 */
  voiceClipGrant: "voice-clip:grant",
  /** 재생 중 클립 메타(전원/청취 가능 인원) */
  voiceClipPlaying: "voice-clip:playing",
  /** 끼어들기·취소·종료로 슬롯 회수 */
  voiceClipStop: "voice-clip:stop",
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
  /** 게스트 음성권한(총괄) */
  voiceAccessSet: "voice-access:set",
  /** 로컬 녹음 클립 큐 등록 */
  voiceClipEnqueue: "voice-clip:enqueue",
  /** 대기 중 클립 취소 */
  voiceClipCancel: "voice-clip:cancel",
  /** 발신자 송출 종료 알림 */
  voiceClipEnded: "voice-clip:ended",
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
  /** POST /api/rooms/:roomId/join-token 으로 받은 짧은 입장 티켓 (필수) */
  joinToken: string;
  /** 클라이언트가 유지하는 안정 peerId (재연결용). 없으면 서버가 발급 */
  peerId?: string;
  /**
   * 가지 경로 힌트 (enterprise). 비우면 서버가 빈 슬롯 배정.
   * mid: "1", team: "1.07", crew: "1.07.03"
   */
  branchPath?: string;
  /** 직속 상위 peerId (team→mid, crew→team) */
  parentPeerId?: string;
}

/** POST /api/rooms/:roomId/join-token 응답 */
export interface JoinTokenResponse {
  ok: true;
  token: string;
  /** Unix 초 */
  exp: number;
}

/** POST /api/rooms/:roomId/host 응답 — 초대자가 방 비밀번호를 정함 */
export interface HostRoomResponse {
  ok: true;
  token: string;
  exp: number;
  /** true면 이번에 새로 비밀번호를 저장함 */
  created: boolean;
}

/** GET /api/rooms/:roomId/invite-status */
export interface RoomInviteStatusResponse {
  ok: true;
  /** 초대자가 이미 비밀번호를 정했는지 (값은 노출하지 않음) */
  hosted: boolean;
}

/** GET /api/presets/macros 응답 */
export interface MacrosPresetResponse {
  ok: true;
  role: IntercomRole;
  macros: { id: MacroId; label: string }[];
}

/** GET /api/presets/roles 응답 */
export interface RolesPresetResponse {
  ok: true;
  roles: { id: IntercomRole; label: string }[];
  channels: { id: ChannelId; label: string }[];
  tier: ContractTier;
  roleTree: boolean;
  situationRoom: boolean;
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

export interface VoiceAccessSetPayload {
  targetPeerId: string;
  access: VoiceAccess;
}

/** 로컬 녹음 후 큐 등록 — audio는 base64(짧은 클립) */
export interface VoiceClipEnqueuePayload {
  mimeType: string;
  durationMs: number;
  /** base64 (data URL prefix 없이) */
  audioBase64: string;
}

export interface VoiceClipCancelPayload {
  clipId: string;
}

export interface VoiceClipEndedPayload {
  clipId: string;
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
  /** 상황실 필터용 가지 경로 */
  branchPath?: string;
}

/** GET /api/features — 계약 티어·기능 플래그 */
export interface FeaturesResponse extends IntercomFeatureFlags {
  ok: true;
  /**
   * 외부 상황실(GPS Tracker 등) 미러 연동 자리.
   * 지금은 계약·인터페이스만 — 실전송은 개별계약 후 활성화.
   */
  externalMirror: ExternalCaptionMirrorInfo;
}

/**
 * 외부 프로젝트 상황실로 자막을 넘길 때 쓰는 공통 페이로드.
 * GPS Tracker·구매자 콘솔 등이 동일 스키마를 구독한다.
 * 이름 말머리: [인터컴]_ 자동화·자료와 맞춤.
 */
export interface ExternalCaptionMirrorEvent {
  /** 스키마 버전 — 깨지지 않게 올릴 때만 증가 */
  schemaVersion: 1;
  source: "intercom";
  /** 예: [인터컴]_caption_mirror */
  event: "caption_mirror";
  roomId: string;
  at: string;
  caption: {
    fromPeerId: string;
    nickname: string;
    role: IntercomRole;
    branchPath: string;
    text: string;
    interim: boolean;
  };
}

/** 미러 전송 방식 (계약 시 선택) */
export type ExternalCaptionMirrorMode = "off" | "webhook" | "socket" | "both";

/** GET /api/features 에 실리는 미러 상태(비밀 URL 값은 넣지 않음) */
export interface ExternalCaptionMirrorInfo {
  /** 코드 경로·계약 자리 존재 */
  available: true;
  mode: ExternalCaptionMirrorMode;
  /** webhook URL 이 env 에 설정돼 있으면 true (값은 노출 안 함) */
  webhookConfigured: boolean;
  /** 외부 소켓 미러 네임스페이스 자리 */
  socketNamespace: "/mirror";
  /** 외부 구독 이벤트 이름 */
  socketEvent: "intercom:caption_mirror";
  schemaVersion: 1;
}

/**
 * 서버 내부 어댑터가 구현할 계약(인터페이스만).
 * 실제 HTTP POST / 외부 소켓 emit 은 enterprise·env 설정 후 붙인다.
 */
export interface CaptionMirrorPublisher {
  publish(event: ExternalCaptionMirrorEvent): void | Promise<void>;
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

/** 큐에 보이는 클립 한 줄(오디오 본문 제외) */
export interface VoiceQueueItem {
  clipId: string;
  fromPeerId: string;
  nickname: string;
  role: IntercomRole;
  durationMs: number;
  /** 총괄 우선이면 true */
  priority: boolean;
  enqueuedAt: string;
  /** 대기열에서의 순서(1=다음). 재생 중이면 0 */
  position: number;
}

export interface VoiceQueueStateBroadcast {
  roomId: string;
  playing: VoiceQueueItem | null;
  waiting: VoiceQueueItem[];
}

export interface VoiceClipGrantBroadcast {
  clipId: string;
  mimeType: string;
  durationMs: number;
  /** 발신자만 받음 — 송출용 오디오 */
  audioBase64: string;
}

export interface VoiceClipPlayingBroadcast {
  clipId: string;
  fromPeerId: string;
  nickname: string;
  role: IntercomRole;
  durationMs: number;
  priority: boolean;
  at: string;
}

export interface VoiceClipStopBroadcast {
  clipId: string;
  reason: "ended" | "cancelled" | "interrupted" | "left";
}
