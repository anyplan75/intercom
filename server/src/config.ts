/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 서버 설정 — 비밀값은 env에서만 읽음.
 */
import { randomBytes } from "node:crypto";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import {
  featureFlagsFor,
  parseContractTier,
  parseSiteProfile,
  type IntercomFeatureFlags,
} from "@intercom/types";

// 루트 .env → server/.env 순으로 읽음 (값은 커밋하지 않음)
loadEnv({ path: path.resolve(process.cwd(), "../.env") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });
loadEnv({ path: path.resolve(__dirname, "../../.env") });

function splitCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const defaultStun = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
];

function resolveCaptionStoreDir(): string {
  if (process.env.CAPTION_STORE_DIR?.trim()) {
    return path.resolve(process.env.CAPTION_STORE_DIR.trim());
  }
  // 기본: 저장소 루트 data/captions (비밀 아님, gitignore)
  return path.resolve(__dirname, "../../data/captions");
}

function resolveRoomInviteStoreDir(): string {
  if (process.env.ROOM_INVITE_STORE_DIR?.trim()) {
    return path.resolve(process.env.ROOM_INVITE_STORE_DIR.trim());
  }
  return path.resolve(__dirname, "../../data/room-invites");
}

function resolveOpsLinkStoreDir(): string {
  if (process.env.OPS_LINK_STORE_DIR?.trim()) {
    return path.resolve(process.env.OPS_LINK_STORE_DIR.trim());
  }
  return path.resolve(__dirname, "../../data/ops-links");
}

function resolveAccountStoreDir(): string {
  if (process.env.ACCOUNT_STORE_DIR?.trim()) {
    return path.resolve(process.env.ACCOUNT_STORE_DIR.trim());
  }
  return path.resolve(__dirname, "../../data/accounts");
}

function resolveConnectionStoreDir(): string {
  if (process.env.CONNECTION_STORE_DIR?.trim()) {
    return path.resolve(process.env.CONNECTION_STORE_DIR.trim());
  }
  return path.resolve(__dirname, "../../data/connections");
}

function resolveFeatures(): IntercomFeatureFlags {
  const tier = parseContractTier(process.env.INTERCOM_TIER);
  const profile = parseSiteProfile(process.env.INTERCOM_PROFILE);
  const base = featureFlagsFor(tier, profile);
  // 개별 플래그로 덮어쓰기 가능 (다른 프로젝트 콘솔 연계 전제)
  // event 프로필은 골격 — env로 강제 켜도 경고만 하고 잠금 유지
  const roleTreeEnv = process.env.INTERCOM_FEATURE_ROLE_TREE?.trim().toLowerCase();
  const opsEnv = process.env.INTERCOM_FEATURE_SITUATION_ROOM?.trim().toLowerCase();
  let roleTree =
    roleTreeEnv === "1" || roleTreeEnv === "true"
      ? true
      : roleTreeEnv === "0" || roleTreeEnv === "false"
        ? false
        : base.roleTree;
  let situationRoom =
    opsEnv === "1" || opsEnv === "true"
      ? true
      : opsEnv === "0" || opsEnv === "false"
        ? false
        : base.situationRoom;
  if (profile === "event") {
    if (roleTree || situationRoom) {
      console.warn(
        "[intercom-server] INTERCOM_PROFILE=event 골격 — roleTree/situationRoom 을 잠급니다. 행사용 풀 구현 전입니다.",
      );
    }
    roleTree = false;
    situationRoom = false;
  }
  return {
    ...base,
    profile,
    roleTree,
    situationRoom,
    capacity: base.capacity,
  };
}

function resolveJoinTokenSecret(): string {
  const fromEnv =
    (process.env.JOIN_TOKEN_SECRET || "").trim() ||
    (process.env.TURN_SECRET || "").trim();
  if (fromEnv) return fromEnv;
  const ephemeral = randomBytes(32).toString("hex");
  console.warn(
    "[intercom-server] JOIN_TOKEN_SECRET 미설정 — 부팅마다 바뀌는 임시 키를 씁니다. 상용에서는 반드시 설정하세요.",
  );
  return ephemeral;
}

/**
 * invite: ROOM_INVITE_SECRET 필수
 * open: 초대 없이 티켓 발급(로컬 LAN 개발용). 상용 Funnel에서는 쓰지 말 것
 */
function resolveJoinAuthMode(): "invite" | "open" {
  const raw = (process.env.JOIN_AUTH_MODE || "").trim().toLowerCase();
  if (raw === "open") return "open";
  if (raw === "invite") return "invite";
  // 기본 invite — 초대자가 방별 비밀번호를 정함
  return "invite";
}

const isProd = process.env.NODE_ENV === "production";
const corsOrigin = splitCsv(process.env.CORS_ORIGIN);
const joinAuthMode = resolveJoinAuthMode();

if (isProd && corsOrigin.length === 0) {
  console.warn(
    "[intercom-server] production 에서 CORS_ORIGIN 이 비어 있습니다. 교차 출처 요청을 거부합니다. 화이트리스트를 넣으세요.",
  );
}

/** invite·production 에서는 자막 로그 공개를 강제 차단 (Funnel 노출 방지) */
function resolveCaptionLogsPublic(): boolean {
  const raw = (process.env.CAPTION_LOGS_PUBLIC || "").trim().toLowerCase();
  const wantsPublic = raw === "1" || raw === "true";
  if (wantsPublic && (isProd || joinAuthMode === "invite")) {
    console.warn(
      "[intercom-server] CAPTION_LOGS_PUBLIC=true 무시 — invite/production 에서는 자막 로그를 공개하지 않습니다.",
    );
    return false;
  }
  return wantsPublic;
}

export const config = {
  port: Number(process.env.PORT || 3100),
  version: process.env.npm_package_version || "0.1.0",
  nodeEnv: process.env.NODE_ENV || "development",
  corsOrigin,
  /** production + CORS_ORIGIN 비어 있으면 개발처럼 열지 않고 같은 출처만(반사) 허용에 가깝게 경고만 — 실제 개방 여부는 아래 http/signaling */
  corsStrict: isProd && corsOrigin.length > 0,
  stunUrls: splitCsv(process.env.STUN_URLS).length
    ? splitCsv(process.env.STUN_URLS)
    : defaultStun,
  turnUrls: splitCsv(process.env.TURN_URLS),
  turnSecret: process.env.TURN_SECRET || "",
  turnRealm: process.env.TURN_REALM || "intercom",
  turnCredentialTtlSec: Number(process.env.TURN_CREDENTIAL_TTL_SECONDS || 86400),
  /** 방 종료 자막 JSON 저장 폴더 — CAPTION_STORE_DIR 로 덮어쓰기 */
  captionStoreDir: resolveCaptionStoreDir(),
  /** 계약 티어·대규모 기능 플래그 (기본 general=소규모) */
  features: resolveFeatures(),
  /**
   * 외부 상황실 웹훅 URL (비밀). 있으면 features.externalMirror.webhookConfigured=true.
   * 실전송은 아직 stub — GPS Tracker 등 연동 시 활성화.
   */
  captionMirrorWebhookUrl: (process.env.CAPTION_MIRROR_WEBHOOK_URL || "").trim(),
  /** 입장 티켓 HMAC 키 */
  joinTokenSecret: resolveJoinTokenSecret(),
  joinTokenTtlSec: Number(process.env.JOIN_TOKEN_TTL_SECONDS || 300),
  joinAuthMode,
  /** 방별 초대 해시 저장 폴더 */
  roomInviteStoreDir: resolveRoomInviteStoreDir(),
  /** 상황실(ops) 링크 토큰 저장 폴더 */
  opsLinkStoreDir: resolveOpsLinkStoreDir(),
  /** 로그인 계정 해시 폴더 */
  accountStoreDir: resolveAccountStoreDir(),
  /** 방별 외부 연결 온오프 저장 폴더 */
  connectionStoreDir: resolveConnectionStoreDir(),
  loginTokenTtlSec: Number(process.env.LOGIN_TOKEN_TTL_SECONDS || 43200),
  /** 상황실 링크 TTL(초). 기본 12시간 */
  opsLinkTtlSec: Number(process.env.OPS_LINK_TTL_SECONDS || 43200),
  /**
   * 개발용 전역 폴백 비밀번호 (상용 금지).
   * JOIN_ALLOW_GLOBAL_INVITE=1 일 때만 join-token 에 허용.
   */
  roomInviteSecret: (process.env.ROOM_INVITE_SECRET || "").trim(),
  allowGlobalInviteFallback: (() => {
    const v = (process.env.JOIN_ALLOW_GLOBAL_INVITE || "").trim().toLowerCase();
    return v === "1" || v === "true";
  })(),
  /** 자막 로그·구매자 콘솔 */
  adminToken: (process.env.ADMIN_TOKEN || "").trim(),
  buyerSessionToken: (process.env.BUYER_SESSION_TOKEN || "").trim(),
  /**
   * 자막 로그 공개 여부. 기본 false(관리자만).
   * invite·production 에서는 CAPTION_LOGS_PUBLIC 을 무시하고 항상 false.
   */
  captionLogsPublic: resolveCaptionLogsPublic(),
};
