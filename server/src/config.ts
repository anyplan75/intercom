import path from "node:path";
import { config as loadEnv } from "dotenv";
import {
  featureFlagsForTier,
  parseContractTier,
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

function resolveFeatures(): IntercomFeatureFlags {
  const tier = parseContractTier(process.env.INTERCOM_TIER);
  const base = featureFlagsForTier(tier);
  // 개별 플래그로 덮어쓰기 가능 (다른 프로젝트 콘솔 연계 전제)
  const roleTreeEnv = process.env.INTERCOM_FEATURE_ROLE_TREE?.trim().toLowerCase();
  const opsEnv = process.env.INTERCOM_FEATURE_SITUATION_ROOM?.trim().toLowerCase();
  return {
    ...base,
    roleTree:
      roleTreeEnv === "1" || roleTreeEnv === "true"
        ? true
        : roleTreeEnv === "0" || roleTreeEnv === "false"
          ? false
          : base.roleTree,
    situationRoom:
      opsEnv === "1" || opsEnv === "true"
        ? true
        : opsEnv === "0" || opsEnv === "false"
          ? false
          : base.situationRoom,
    capacity: base.capacity,
  };
}

export const config = {
  port: Number(process.env.PORT || 3100),
  version: process.env.npm_package_version || "0.1.0",
  corsOrigin: splitCsv(process.env.CORS_ORIGIN),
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
};
