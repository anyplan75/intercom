/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 입장 티켓(join-token) 발급·검증 — 비밀값은 env에서만 읽음.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "./config";

export interface JoinTokenClaims {
  roomId: string;
  exp: number;
  /** invite | buyer */
  via: "invite" | "buyer";
}

function signingKey(): string {
  return config.joinTokenSecret;
}

function b64url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromB64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + pad;
  return Buffer.from(b64, "base64");
}

function safeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** HMAC 서명 티켓 만들기 */
export function mintJoinToken(
  roomId: string,
  via: JoinTokenClaims["via"] = "invite",
): { token: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + config.joinTokenTtlSec;
  const payload = b64url(
    Buffer.from(JSON.stringify({ roomId: roomId.toUpperCase(), exp, via }), "utf8"),
  );
  const sig = b64url(
    createHmac("sha256", signingKey()).update(payload).digest(),
  );
  return { token: `${payload}.${sig}`, exp };
}

/** 티켓 검증. roomId를 주면 방 일치도 확인 */
export function verifyJoinToken(
  token: string | undefined | null,
  roomId?: string,
): { ok: true; claims: JoinTokenClaims } | { ok: false; code: string; message: string } {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return { ok: false, code: "missing_join_token", message: "입장 티켓(joinToken)이 필요합니다" };
  }
  const [payload, sig] = token.split(".", 2);
  if (!payload || !sig) {
    return { ok: false, code: "bad_join_token", message: "입장 티켓 형식이 올바르지 않습니다" };
  }
  const expected = b64url(
    createHmac("sha256", signingKey()).update(payload).digest(),
  );
  if (!safeEqualStr(expected, sig)) {
    return { ok: false, code: "bad_join_token", message: "입장 티켓 서명이 올바르지 않습니다" };
  }
  let claims: JoinTokenClaims;
  try {
    claims = JSON.parse(fromB64url(payload).toString("utf8")) as JoinTokenClaims;
  } catch {
    return { ok: false, code: "bad_join_token", message: "입장 티켓을 읽을 수 없습니다" };
  }
  if (!claims?.roomId || typeof claims.exp !== "number") {
    return { ok: false, code: "bad_join_token", message: "입장 티켓 내용이 올바르지 않습니다" };
  }
  if (claims.exp < Math.floor(Date.now() / 1000)) {
    return { ok: false, code: "join_token_expired", message: "입장 티켓이 만료되었습니다" };
  }
  if (roomId && claims.roomId !== roomId.trim().toUpperCase()) {
    return { ok: false, code: "join_token_room", message: "입장 티켓이 이 방과 맞지 않습니다" };
  }
  return { ok: true, claims };
}

export type MintJoinTokenBody = {
  inviteSecret?: string;
  buyerSession?: string;
};

/**
 * 초대 비밀 또는 구매자 세션으로 티켓 발급.
 * - invite: ROOM_INVITE_SECRET 와 일치 (또는 JOIN_AUTH_MODE=open)
 * - buyer: ADMIN_TOKEN / BUYER_SESSION_TOKEN 과 일치
 */
export function tryMintJoinToken(
  roomId: string,
  body: MintJoinTokenBody,
): { ok: true; token: string; exp: number } | { ok: false; status: number; code: string; message: string } {
  const rid = roomId.trim().toUpperCase();
  if (!rid || rid.length > 32) {
    return { ok: false, status: 400, code: "bad_room", message: "방 번호가 올바르지 않습니다" };
  }

  const buyer = (body.buyerSession || "").trim();
  if (buyer) {
    if (!config.adminToken && !config.buyerSessionToken) {
      return {
        ok: false,
        status: 503,
        code: "buyer_not_configured",
        message: "구매자 세션이 서버에 설정되지 않았습니다",
      };
    }
    const okBuyer =
      (config.buyerSessionToken && safeEqualStr(buyer, config.buyerSessionToken)) ||
      (config.adminToken && safeEqualStr(buyer, config.adminToken));
    if (!okBuyer) {
      return { ok: false, status: 401, code: "bad_buyer_session", message: "구매자 세션이 올바르지 않습니다" };
    }
    const minted = mintJoinToken(rid, "buyer");
    return { ok: true, ...minted };
  }

  const invite = (body.inviteSecret || "").trim();
  if (config.joinAuthMode === "open") {
    const minted = mintJoinToken(rid, "invite");
    return { ok: true, ...minted };
  }

  if (!config.roomInviteSecret) {
    return {
      ok: false,
      status: 503,
      code: "invite_not_configured",
      message: "서버에 ROOM_INVITE_SECRET 이 없습니다. 관리자에게 문의하세요",
    };
  }
  if (!invite || !safeEqualStr(invite, config.roomInviteSecret)) {
    return { ok: false, status: 401, code: "bad_invite", message: "초대 비밀번호가 올바르지 않습니다" };
  }
  const minted = mintJoinToken(rid, "invite");
  return { ok: true, ...minted };
}

/** 관리자/구매자 토큰 헤더 검증 (자막 로그 등) */
export function verifyAdminOrBuyer(
  headerValue: string | undefined | null,
): boolean {
  const raw = (headerValue || "").trim();
  if (!raw) return false;
  const token = raw.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  if (config.adminToken && safeEqualStr(token, config.adminToken)) return true;
  if (config.buyerSessionToken && safeEqualStr(token, config.buyerSessionToken)) {
    return true;
  }
  return false;
}

/** 부팅 시 서명 키 부족하면 임시 키 (재시작 시 기존 티켓 무효) */
export function ensureJoinTokenSecretBoot(): string {
  if (config.joinTokenSecret) return config.joinTokenSecret;
  const ephemeral = randomBytes(32).toString("hex");
  console.warn(
    "[intercom-server] JOIN_TOKEN_SECRET 미설정 — 부팅마다 바뀌는 임시 키를 씁니다. 상용에서는 반드시 설정하세요.",
  );
  return ephemeral;
}
