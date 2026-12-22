/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 이름·전화번호·비밀번호로 로그인한 뒤, 초대 비밀번호 없이 입장 티켓을 받음.
 * NDI Camera·Control 연동용. 공식 인터컴 게스트 초대 입장은 그대로 둠.
 */
import { verifyLoginToken } from "./accounts";
import { mintJoinToken } from "./joinToken";
import { findRosterByPhone, listRoster } from "./roster";
import { listHostedRoomIds, roomInviteExists } from "./roomInvites";

export function tryMintJoinTokenByLogin(body: {
  loginToken?: string;
  roomId?: string;
}):
  | { ok: true; token: string; exp: number; roomId: string }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      rooms?: Array<{ roomId: string }>;
    } {
  const login = verifyLoginToken(body.loginToken);
  if (!login.ok) {
    return { ok: false, status: 401, code: login.code, message: login.message };
  }
  const phone = login.claims.phone;
  const hosted = listHostedRoomIds();
  const rosterHits = hosted.filter((roomId) => findRosterByPhone(roomId, phone));
  const openRooms = hosted.filter((roomId) => listRoster(roomId).length === 0);
  const candidates = rosterHits.length > 0 ? rosterHits : openRooms;
  const picked = typeof body.roomId === "string" ? body.roomId.trim().toUpperCase() : "";

  if (picked) {
    if (!roomInviteExists(picked)) {
      return {
        ok: false,
        status: 404,
        code: "room_not_hosted",
        message: "아직 열린 방이 없습니다. 총괄이 먼저 방을 열어 주세요",
      };
    }
    const roster = listRoster(picked);
    if (roster.length > 0 && !findRosterByPhone(picked, phone)) {
      return {
        ok: false,
        status: 403,
        code: "not_on_roster",
        message: "팀 구성에 없는 전화번호입니다. 총괄 또는 감독에게 등록을 요청하세요",
      };
    }
    const minted = mintJoinToken(picked, "invite");
    return { ok: true, ...minted, roomId: picked };
  }

  if (candidates.length === 0) {
    const anyRoster = hosted.some((roomId) => listRoster(roomId).length > 0);
    return {
      ok: false,
      status: anyRoster ? 403 : 404,
      code: anyRoster ? "not_on_roster" : "no_open_room",
      message: anyRoster
        ? "팀 구성에 없는 전화번호입니다. 총괄 또는 감독에게 등록을 요청하세요"
        : "아직 열린 방이 없습니다. 총괄이 먼저 방을 열어 주세요",
    };
  }
  if (candidates.length > 1) {
    return {
      ok: false,
      status: 409,
      code: "login_overlap",
      message: "열린 방이 여러 개입니다. 목록에서 고르세요",
      rooms: candidates.map((roomId) => ({ roomId })),
    };
  }
  const roomId = candidates[0]!;
  const minted = mintJoinToken(roomId, "invite");
  return { ok: true, ...minted, roomId };
}
