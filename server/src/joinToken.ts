/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 입장 티켓(join-token) 발급·검증 — 비밀값은 env에서만 읽음.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { loginOrRegister } from "./accounts";
import { config } from "./config";
import { mintOpsLink, verifyOpsLink } from "./opsLinks";
import {
  allocateRoomId,
  findRoomIdByInviteSecret,
  findRoomIdsByInviteSecret,
  generateInviteSecret,
  hostSetOrVerifyInvite,
  listHostedRoomIds,
  roomInviteExists,
  verifyGlobalInviteFallback,
  verifyRoomInvite,
} from "./roomInvites";
import { findRosterByPhone, listRoster } from "./roster";

export interface JoinTokenClaims {
  roomId: string;
  exp: number;
  /** invite | buyer | host | ops(상황실 링크) */
  via: "invite" | "buyer" | "host" | "ops";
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
  /** 관리자가 발급한 상황실 링크 토큰 */
  opsToken?: string;
  /** 같은 비밀번호가 여러 방일 때 고른 방 */
  roomId?: string;
  /** 이름·전화번호·비밀번호 로그인 입장 */
  name?: string;
  phone?: string;
  password?: string;
};

export type HostRoomBody = {
  inviteSecret?: string;
};

/**
 * 초대자: 방 초대 비밀번호를 정하거나(최초) 같은 비번으로 재입장 티켓.
 */
export function tryHostRoom(
  roomId: string,
  body: HostRoomBody,
):
  | { ok: true; token: string; exp: number; created: boolean; roomId: string }
  | { ok: false; status: number; code: string; message: string } {
  const rid = roomId.trim().toUpperCase();
  if (!rid || rid.length > 32) {
    return { ok: false, status: 400, code: "bad_room", message: "방 번호가 올바르지 않습니다" };
  }
  if (config.joinAuthMode === "open") {
    const secret = (body.inviteSecret || "").trim();
    if (secret.length >= 4) {
      hostSetOrVerifyInvite(rid, secret);
    }
    const minted = mintJoinToken(rid, "host");
    return { ok: true, ...minted, created: false, roomId: rid };
  }
  const result = hostSetOrVerifyInvite(rid, body.inviteSecret || "");
  if (!result.ok) {
    const status = result.code === "bad_invite" ? 401 : 400;
    return { ok: false, status, code: result.code, message: result.message };
  }
  const minted = mintJoinToken(rid, "host");
  return { ok: true, ...minted, created: result.created, roomId: rid };
}

/**
 * 호스트(앱을 바로 켠 총괄): 방 번호 없이 세션을 염.
 * - 저장된 초대 비밀번호가 아직 유효하면 그 방으로 재입장
 * - 아니면 내부 방 번호와 초대 비밀번호를 새로 만듦
 */
export function tryHostSession(body: HostRoomBody):
  | {
      ok: true;
      token: string;
      exp: number;
      created: boolean;
      roomId: string;
      inviteSecret: string;
    }
  | { ok: false; status: number; code: string; message: string } {
  const resume = (body.inviteSecret || "").trim();
  if (resume.length >= 4) {
    const matches = findRoomIdsByInviteSecret(resume);
    if (matches.length > 1) {
      return {
        ok: false,
        status: 409,
        code: "invite_overlap",
        message: "같은 비밀번호의 방이 여러 개입니다. 목록에서 고르세요",
      };
    }
    const existing = matches[0];
    if (existing) {
      const hosted = tryHostRoom(existing, { inviteSecret: resume });
      if (!hosted.ok) return hosted;
      return {
        ok: true,
        token: hosted.token,
        exp: hosted.exp,
        created: false,
        roomId: existing,
        inviteSecret: resume,
      };
    }
  }

  const roomId = allocateRoomId();
  const inviteSecret =
    resume.length >= 4 && resume.length <= 128 ? resume : generateInviteSecret();
  if (findRoomIdsByInviteSecret(inviteSecret).length > 0) {
    return {
      ok: false,
      status: 409,
      code: "invite_taken",
      message: "이 초대 비밀번호는 다른 방에서 쓰고 있습니다. 잠시 후 다시 시작하세요",
    };
  }
  const hosted = tryHostRoom(roomId, { inviteSecret });
  if (!hosted.ok) return hosted;
  return {
    ok: true,
    token: hosted.token,
    exp: hosted.exp,
    created: hosted.created,
    roomId,
    inviteSecret,
  };
}

/** 팀 구성이 없으면 누구든, 있으면 그 전화번호만 이 방에 해당 */
function phoneAppliesToRoom(roomId: string, phone: string): boolean {
  const roster = listRoster(roomId);
  if (roster.length === 0) return true;
  return Boolean(findRosterByPhone(roomId, phone));
}

/**
 * 입장자: 이름·전화번호·비밀번호 조합을 확인한 뒤 방을 찾음.
 * 비밀번호(또는 QR의 초대 정보)가 방 초대 비밀번호와 같으면 그 방들만 보고,
 * 아니면 전화번호가 팀 구성에 있는 방을 봄. 방 비밀번호를 모르는 사람은 빈 방에 들어가지 않음.
 * 방 겹침 목록은 비밀번호와 전화번호가 둘 다 해당하는 방이 여러 개일 때만.
 */
export function tryMintJoinTokenByLogin(
  body: MintJoinTokenBody,
):
  | {
      ok: true;
      token: string;
      exp: number;
      roomId: string;
      loginToken: string;
      name: string;
      phone: string;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      rooms?: Array<{ roomId: string }>;
    } {
  const login = loginOrRegister({
    name: body.name,
    phone: body.phone,
    password: body.password,
  });
  if (!login.ok) {
    return {
      ok: false,
      status: login.status,
      code: login.code,
      message: login.message,
    };
  }

  const hosted = listHostedRoomIds();
  const password = (body.password || "").trim();
  const inviteKey = (body.inviteSecret || "").trim();
  const passwordRooms = inviteKey.length >= 4
    ? findRoomIdsByInviteSecret(inviteKey)
    : findRoomIdsByInviteSecret(password);

  let candidates: string[];
  if (passwordRooms.length > 0) {
    candidates = passwordRooms.filter((id) => phoneAppliesToRoom(id, login.phone));
  } else {
    candidates = hosted.filter((id) =>
      Boolean(findRosterByPhone(id, login.phone)),
    );
  }

  const picked = (body.roomId || "").trim().toUpperCase();
  if (candidates.length === 0) {
    return {
      ok: false,
      status: 401,
      code: "no_matching_room",
      message: "이름·전화번호·비밀번호에 맞는 열린 방이 없습니다",
    };
  }
  if (candidates.length > 1 && !picked) {
    return {
      ok: false,
      status: 409,
      code: "invite_overlap",
      message: "비밀번호와 전화번호가 여러 방에 해당합니다. 목록에서 고르세요",
      rooms: candidates.map((roomId) => ({ roomId })),
    };
  }
  const roomId = picked || candidates[0]!;
  if (!candidates.includes(roomId)) {
    return {
      ok: false,
      status: 401,
      code: "bad_room",
      message: "고른 방이 이 비밀번호·전화번호와 맞지 않습니다",
    };
  }
  const minted = mintJoinToken(roomId, "invite");
  return {
    ok: true,
    token: minted.token,
    exp: minted.exp,
    roomId,
    loginToken: login.token,
    name: login.name,
    phone: login.phone,
  };
}

/**
 * 입장자: 방 번호 없이 초대 비밀번호만으로 티켓.
 */
export function tryMintJoinTokenBySecret(
  body: MintJoinTokenBody,
):
  | { ok: true; token: string; exp: number; roomId: string }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      rooms?: Array<{ roomId: string }>;
    } {
  const invite = (body.inviteSecret || "").trim();
  if (invite.length < 4) {
    return {
      ok: false,
      status: 400,
      code: "bad_invite_secret",
      message: "초대 비밀번호는 4자 이상이어야 합니다",
    };
  }
  const matches = findRoomIdsByInviteSecret(invite);
  const picked = (body.roomId || "").trim().toUpperCase();
  if (matches.length === 0) {
    if (verifyGlobalInviteFallback(invite)) {
      return {
        ok: false,
        status: 400,
        code: "need_room",
        message: "개발용 전역 비밀번호는 방 번호가 필요합니다",
      };
    }
    return {
      ok: false,
      status: 401,
      code: "bad_invite",
      message: "초대 비밀번호가 올바르지 않거나 아직 열린 방이 없습니다",
    };
  }
  if (matches.length > 1 && !picked) {
    return {
      ok: false,
      status: 409,
      code: "invite_overlap",
      message: "같은 비밀번호의 방이 여러 개입니다. 목록에서 고르세요",
      rooms: matches.map((roomId) => ({ roomId })),
    };
  }
  const roomId = picked || matches[0]!;
  if (!matches.includes(roomId)) {
    return {
      ok: false,
      status: 401,
      code: "bad_invite",
      message: "고른 방이 이 비밀번호와 맞지 않습니다",
    };
  }
  const minted = tryMintJoinToken(roomId, { inviteSecret: invite });
  if (!minted.ok) return minted;
  return { ok: true, token: minted.token, exp: minted.exp, roomId };
}

/**
 * 입장자: 초대자가 정한 방 비밀번호로 티켓 발급.
 * - open: 비번 없이 발급
 * - invite: 방별 해시 검증 (없으면 초대자가 먼저 host 해야 함)
 * - 개발 폴백만: JOIN_ALLOW_GLOBAL_INVITE=1 + ROOM_INVITE_SECRET
 */
export function tryMintJoinToken(
  roomId: string,
  body: MintJoinTokenBody,
): { ok: true; token: string; exp: number } | { ok: false; status: number; code: string; message: string } {
  const rid = roomId.trim().toUpperCase();
  if (!rid || rid.length > 32) {
    return { ok: false, status: 400, code: "bad_room", message: "방 번호가 올바르지 않습니다" };
  }

  /** 상황실 링크 — 관리자가 정한 토큰만 */
  const opsToken = (body.opsToken || "").trim();
  if (opsToken) {
    if (!config.features.situationRoom) {
      return {
        ok: false,
        status: 403,
        code: "feature_locked",
        message: "상황실은 이 계약에서 사용할 수 없습니다",
      };
    }
    if (!verifyOpsLink(rid, opsToken)) {
      return {
        ok: false,
        status: 401,
        code: "bad_ops_link",
        message: "상황실 링크가 올바르지 않거나 만료되었습니다",
      };
    }
    const minted = mintJoinToken(rid, "ops");
    return { ok: true, ...minted };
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

  if (roomInviteExists(rid)) {
    if (!invite || !verifyRoomInvite(rid, invite)) {
      return { ok: false, status: 401, code: "bad_invite", message: "초대 비밀번호가 올바르지 않습니다" };
    }
    const minted = mintJoinToken(rid, "invite");
    return { ok: true, ...minted };
  }

  // 방이 아직 없음 — 개발용 전역 폴백만 허용
  if (verifyGlobalInviteFallback(invite)) {
    const minted = mintJoinToken(rid, "invite");
    return { ok: true, ...minted };
  }

  return {
    ok: false,
    status: 404,
    code: "room_not_hosted",
    message: "아직 열린 방이 아닙니다. 초대자가 먼저 「방 만들기」로 초대 비밀번호를 정해 주세요",
  };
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

export type IssueOpsLinkBody = {
  /** 관리자 Bearer와 별도로, 방 초대 비밀번호로도 발급 가능 */
  inviteSecret?: string;
  adminToken?: string;
};

/**
 * 상황실 링크 발급 — 관리자 토큰 또는 해당 방 초대 비밀번호.
 * 방이 아직 host 되지 않았으면 거부.
 */
export function tryIssueOpsLink(
  roomId: string,
  body: IssueOpsLinkBody,
  adminHeader?: string | null,
):
  | { ok: true; opsToken: string; exp: number; query: string }
  | { ok: false; status: number; code: string; message: string } {
  const rid = roomId.trim().toUpperCase();
  if (!rid || rid.length > 32) {
    return { ok: false, status: 400, code: "bad_room", message: "방 번호가 올바르지 않습니다" };
  }
  if (!config.features.situationRoom) {
    return {
      ok: false,
      status: 403,
      code: "feature_locked",
      message: "상황실은 개별계약(enterprise)에서만 사용할 수 있습니다",
    };
  }
  if (!roomInviteExists(rid) && config.joinAuthMode !== "open") {
    return {
      ok: false,
      status: 404,
      code: "room_not_hosted",
      message: "아직 열린 방이 아닙니다. 초대자가 먼저 방을 만들어 주세요",
    };
  }

  const headerOk = verifyAdminOrBuyer(adminHeader);
  const bodyAdmin = (body.adminToken || "").trim();
  const bodyAdminOk =
    Boolean(bodyAdmin) &&
    ((config.adminToken && safeEqualStr(bodyAdmin, config.adminToken)) ||
      (config.buyerSessionToken &&
        safeEqualStr(bodyAdmin, config.buyerSessionToken)));
  const invite = (body.inviteSecret || "").trim();
  const inviteOk =
    config.joinAuthMode === "open" ||
    (Boolean(invite) && verifyRoomInvite(rid, invite)) ||
    (Boolean(invite) && verifyGlobalInviteFallback(invite));

  if (!headerOk && !bodyAdminOk && !inviteOk) {
    return {
      ok: false,
      status: 401,
      code: "ops_link_forbidden",
      message: "상황실 링크는 관리자 또는 방 초대 비밀번호로만 발급할 수 있습니다",
    };
  }

  const minted = mintOpsLink(rid);
  return { ok: true, ...minted };
}

/** 방 번호 없이 초대 비밀번호로 상황실 링크 발급 */
export function tryIssueOpsLinkBySecret(
  body: IssueOpsLinkBody,
  adminHeader?: string | null,
):
  | { ok: true; opsToken: string; exp: number; query: string }
  | { ok: false; status: number; code: string; message: string } {
  const invite = (body.inviteSecret || "").trim();
  const headerOk = Boolean(adminHeader && adminHeader.trim());
  if (!invite && !headerOk && !(body.adminToken || "").trim()) {
    return {
      ok: false,
      status: 401,
      code: "ops_link_forbidden",
      message: "상황실 링크는 관리자 또는 초대 비밀번호로만 발급할 수 있습니다",
    };
  }
  if (invite) {
    const roomId = findRoomIdByInviteSecret(invite);
    if (!roomId) {
      return {
        ok: false,
        status: 401,
        code: "bad_invite",
        message: "초대 비밀번호가 올바르지 않거나 아직 열린 방이 없습니다",
      };
    }
    return tryIssueOpsLink(roomId, body, adminHeader);
  }
  return {
    ok: false,
    status: 400,
    code: "need_room",
    message: "관리자 발급은 방 번호가 있는 기존 경로를 쓰세요",
  };
}
