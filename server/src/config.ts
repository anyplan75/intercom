import path from "node:path";
import { config as loadEnv } from "dotenv";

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
};
