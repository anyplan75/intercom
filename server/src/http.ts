/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * HTTP API — health / ICE / join-token / presets / caption-logs(관리자)
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import type { FeaturesResponse, HealthResponse } from "@intercom/types";
import { getExternalMirrorInfo } from "./captionMirror";
import { captionStore } from "./captionStore";
import { config } from "./config";
import { buildIceConfig } from "./ice";
import {
  tryHostRoom,
  tryHostSession,
  tryIssueOpsLink,
  tryIssueOpsLinkBySecret,
  tryMintJoinToken,
  tryMintJoinTokenByLogin,
  tryMintJoinTokenBySecret,
  verifyAdminOrBuyer,
  verifyJoinToken,
} from "./joinToken";
import { macrosForRolePreset, rolesPreset } from "./presets";
import { roomInviteExists } from "./roomInvites";
import { rooms } from "./rooms";
import { normalizeRole } from "@intercom/types";
import { loginOrRegister, verifyLoginToken } from "./accounts";
import {
  listRoster,
  removeRosterMember,
  upsertRosterMember,
  type RosterMember,
} from "./roster";
import type { IntercomRole } from "@intercom/types";

const startedAt = Date.now();

/** Next `output: "export"` 산출물 — 있으면 시그널링과 같은 포트로 웹 UI 제공 */
function resolveWebOutDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "../apps/web/out"),
    path.resolve(process.cwd(), "apps/web/out"),
    path.resolve(__dirname, "../../apps/web/out"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "index.html"))) return dir;
  }
  return null;
}

function adminAuthFromReq(req: express.Request): boolean {
  const h =
    req.header("authorization") ||
    req.header("x-admin-token") ||
    req.header("x-buyer-session");
  return verifyAdminOrBuyer(h);
}

function joinTokenFromReq(req: express.Request): string | undefined {
  const q = typeof req.query.joinToken === "string" ? req.query.joinToken : "";
  if (q.trim()) return q.trim();
  const h = req.header("x-join-token") || req.header("authorization");
  if (!h) return undefined;
  return h.replace(/^Bearer\s+/i, "").trim() || undefined;
}

export function createHttpApp() {
  const app = express();

  const corsOptions: cors.CorsOptions =
    config.corsOrigin.length > 0
      ? { origin: config.corsOrigin, credentials: true }
      : config.nodeEnv === "production"
        ? {
            // 상용·Funnel: 화이트리스트 없으면 교차 출처 거부 (같은 출처 정적 서빙은 CORS 불필요)
            origin: false,
          }
        : { origin: true };

  app.use(cors(corsOptions));
  app.use(express.json({ limit: "32kb" }));

  app.post("/api/login", (req, res) => {
    const body = (req.body || {}) as {
      name?: string;
      phone?: string;
      password?: string;
    };
    const result = loginOrRegister(body);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      exp: result.exp,
      name: result.name,
      phone: result.phone,
      created: result.created,
    });
  });

  function rosterActor(req: express.Request):
    | {
        ok: true;
        roomId: string;
        role: IntercomRole;
        branchPath: string;
      }
    | { ok: false; status: number; code: string; message: string } {
    const login = verifyLoginToken(
      (typeof req.query.loginToken === "string" && req.query.loginToken) ||
        req.header("x-login-token") ||
        ((req.body || {}) as { loginToken?: string }).loginToken,
    );
    if (!login.ok) {
      return { ok: false, status: 401, code: login.code, message: login.message };
    }
    const joinToken =
      (typeof req.query.joinToken === "string" && req.query.joinToken) ||
      req.header("x-join-token") ||
      ((req.body || {}) as { joinToken?: string }).joinToken;
    const checked = verifyJoinToken(joinToken);
    if (!checked.ok) {
      return { ok: false, status: 401, code: checked.code, message: checked.message };
    }
    const roomId = checked.claims.roomId;
    const actor = rooms.findByPhone(roomId, login.claims.phone);
    if (!actor) {
      return {
        ok: false,
        status: 403,
        code: "not_in_room",
        message: "방에 들어간 뒤 팀을 구성하세요",
      };
    }
    return {
      ok: true,
      roomId,
      role: actor.role,
      branchPath: actor.branchPath,
    };
  }

  function visibleRoster(
    actor: { role: IntercomRole; branchPath: string },
    members: RosterMember[],
  ): RosterMember[] {
    if (actor.role === "lead") return members;
    if (actor.role === "mid" || actor.role === "team") {
      const slot = Number((actor.branchPath || "").split(".")[0]);
      return members.filter(
        (m) => m.role === "crew" && Number(m.branchPath.split(".")[0]) === slot,
      );
    }
    return [];
  }

  app.get("/api/roster", (req, res) => {
    const actor = rosterActor(req);
    if (!actor.ok) {
      res.status(actor.status).json({ ok: false, code: actor.code, message: actor.message });
      return;
    }
    if (actor.role !== "lead" && actor.role !== "mid" && actor.role !== "team") {
      res.status(403).json({
        ok: false,
        code: "forbidden",
        message: "총괄 또는 감독만 팀 구성을 볼 수 있습니다",
      });
      return;
    }
    res.json({ ok: true, members: visibleRoster(actor, listRoster(actor.roomId)) });
  });

  app.post("/api/roster", (req, res) => {
    const actor = rosterActor(req);
    if (!actor.ok) {
      res.status(actor.status).json({ ok: false, code: actor.code, message: actor.message });
      return;
    }
    const body = (req.body || {}) as {
      id?: string;
      name?: string;
      phone?: string;
      password?: string;
      role?: string;
      deptSlot?: number;
    };
    const role = normalizeRole(body.role) || "crew";
    const result = upsertRosterMember({
      roomId: actor.roomId,
      actorRole: actor.role,
      actorBranchPath: actor.branchPath,
      id: body.id,
      name: body.name || "",
      phone: body.phone || "",
      password: body.password,
      role,
      deptSlot: body.deptSlot,
    });
    if (!result.ok) {
      res.status(result.code === "forbidden" ? 403 : 400).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      member: result.member,
      members: visibleRoster(actor, listRoster(actor.roomId)),
    });
  });

  app.post("/api/roster/remove", (req, res) => {
    const actor = rosterActor(req);
    if (!actor.ok) {
      res.status(actor.status).json({ ok: false, code: actor.code, message: actor.message });
      return;
    }
    const id = String(((req.body || {}) as { id?: string }).id || "");
    const result = removeRosterMember({
      roomId: actor.roomId,
      actorRole: actor.role,
      actorBranchPath: actor.branchPath,
      id,
    });
    if (!result.ok) {
      res.status(result.code === "forbidden" ? 403 : 400).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({ ok: true, members: visibleRoster(actor, listRoster(actor.roomId)) });
  });

  app.get("/health", (_req, res) => {
    const body: HealthResponse = {
      ok: true,
      service: "intercom-server",
      version: config.version,
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      onlineDevices: rooms.peerCount(),
      roomCount: rooms.roomCount(),
    };
    res.json(body);
  });

  /**
   * ICE 설정 — joinToken 필수(방 티켓).
   * 관리자 토큰이 있으면 예외적으로 허용(콘솔·점검용).
   */
  app.get("/api/ice-config", (req, res) => {
    if (adminAuthFromReq(req)) {
      const userId =
        typeof req.query.userId === "string" && req.query.userId.trim()
          ? req.query.userId.trim().slice(0, 64)
          : "admin";
      res.json(buildIceConfig(userId));
      return;
    }
    const token = joinTokenFromReq(req);
    const roomHint =
      typeof req.query.roomId === "string" ? req.query.roomId : undefined;
    const verified = verifyJoinToken(token, roomHint);
    if (!verified.ok) {
      res.status(401).json({ ok: false, code: verified.code, message: verified.message });
      return;
    }
    const userId =
      typeof req.query.userId === "string" && req.query.userId.trim()
        ? req.query.userId.trim().slice(0, 64)
        : verified.claims.roomId;
    res.json(buildIceConfig(userId));
  });

  /** 계약 티어·기능 플래그·외부 미러 자리 (비밀 URL 값은 넣지 않음) */
  app.get("/api/features", (_req, res) => {
    const body: FeaturesResponse = {
      ok: true,
      ...config.features,
      externalMirror: getExternalMirrorInfo(),
    };
    res.json(body);
  });

  /**
   * 호스트(앱을 바로 켠 총괄): 방 번호 없이 세션 시작.
   * 초대 비밀번호는 서버가 만들거나, 재시작이면 이전 비밀번호로 같은 방에 붙음.
   */
  app.post("/api/host", (req, res) => {
    const body = (req.body || {}) as { inviteSecret?: string };
    const result = tryHostSession(body);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      exp: result.exp,
      created: result.created,
      roomId: result.roomId,
      inviteSecret: result.inviteSecret,
    });
  });

  /** 입장자: 이름·전화번호·비밀번호. 예전 초대 비밀번호만 보내는 요청도 받음 */
  app.post("/api/join-token", (req, res) => {
    const body = (req.body || {}) as {
      inviteSecret?: string;
      roomId?: string;
      name?: string;
      phone?: string;
      password?: string;
    };
    const wantsLogin = Boolean(
      (body.name || "").trim() ||
        (body.phone || "").trim() ||
        (body.password || "").trim(),
    );
    if (wantsLogin) {
      const result = tryMintJoinTokenByLogin(body);
      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          code: result.code,
          message: result.message,
          rooms: result.rooms,
        });
        return;
      }
      res.json({
        ok: true,
        token: result.token,
        exp: result.exp,
        roomId: result.roomId,
        loginToken: result.loginToken,
        name: result.name,
        phone: result.phone,
      });
      return;
    }
    const result = tryMintJoinTokenBySecret(body);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
        rooms: result.rooms,
      });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      exp: result.exp,
      roomId: result.roomId,
    });
  });

  /** 상황실 링크 — 방 번호 없이 초대 비밀번호로 발급 */
  app.post("/api/ops-link", (req, res) => {
    const body = (req.body || {}) as { inviteSecret?: string; adminToken?: string };
    const result = tryIssueOpsLinkBySecret(
      body,
      req.header("authorization") || req.header("x-admin-token"),
    );
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      opsToken: result.opsToken,
      exp: result.exp,
      query: result.query,
    });
  });

  /**
   * 초대자(방 만들기): 이 방의 초대 비밀번호를 정함.
   * 최초면 저장, 이미 있으면 같은 비번일 때만 티켓 재발급.
   */
  app.post("/api/rooms/:roomId/host", (req, res) => {
    const roomId = String(req.params.roomId || "");
    const body = (req.body || {}) as { inviteSecret?: string };
    const result = tryHostRoom(roomId, body);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
      exp: result.exp,
      created: result.created,
    });
  });

  /** 방 초대 설정 여부(비밀번호 값은 노출하지 않음) */
  app.get("/api/rooms/:roomId/invite-status", (req, res) => {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    if (!roomId) {
      res.status(400).json({ ok: false, message: "방 번호가 필요합니다" });
      return;
    }
    res.json({ ok: true, hosted: roomInviteExists(roomId) });
  });

  /** 입장자: 초대 비밀번호 또는 상황실(ops) 링크로 입장 티켓 */
  app.post("/api/rooms/:roomId/join-token", (req, res) => {
    const roomId = String(req.params.roomId || "");
    const body = (req.body || {}) as {
      inviteSecret?: string;
      buyerSession?: string;
      opsToken?: string;
    };
    const result = tryMintJoinToken(roomId, body);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({ ok: true, token: result.token, exp: result.exp });
  });

  /**
   * 상황실 링크 발급 — 관리자 또는 방 초대 비밀번호.
   * 감독/운영이 이 링크만 열면 ops로 입장. 일반 역할 선택으로는 ops 불가.
   */
  app.post("/api/rooms/:roomId/ops-link", (req, res) => {
    const roomId = String(req.params.roomId || "");
    const body = (req.body || {}) as { inviteSecret?: string; adminToken?: string };
    const result = tryIssueOpsLink(roomId, body, req.header("authorization") || req.header("x-admin-token"));
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      opsToken: result.opsToken,
      exp: result.exp,
      query: result.query,
    });
  });

  /** 역할별 상용구 (서버 권위) */
  app.get("/api/presets/macros", (req, res) => {
    const raw = typeof req.query.role === "string" ? req.query.role : "crew";
    const role = normalizeRole(raw) || "crew";
    res.json(macrosForRolePreset(role));
  });

  /** UI용 역할·채널 라벨 */
  app.get("/api/presets/roles", (_req, res) => {
    res.json(rolesPreset());
  });

  /**
   * 자막 로그 — 기본 관리자/구매자만.
   * CAPTION_LOGS_PUBLIC=true 일 때만 공개(Funnel·상용에서는 금지).
   */
  app.get("/api/caption-logs", (req, res) => {
    if (!config.captionLogsPublic && !adminAuthFromReq(req)) {
      res.status(401).json({
        ok: false,
        code: "caption_logs_forbidden",
        message: "자막 로그는 관리자·구매자만 볼 수 있습니다",
      });
      return;
    }
    res.json({ ok: true, logs: captionStore.list() });
  });

  app.get("/api/caption-logs/:id", (req, res) => {
    if (!config.captionLogsPublic && !adminAuthFromReq(req)) {
      res.status(401).json({
        ok: false,
        code: "caption_logs_forbidden",
        message: "자막 로그는 관리자·구매자만 볼 수 있습니다",
      });
      return;
    }
    const id = String(req.params.id || "").trim();
    if (!id || id.includes("..") || id.includes("/") || id.includes("\\")) {
      res.status(400).json({ ok: false, message: "잘못된 id" });
      return;
    }
    const log = captionStore.read(id);
    if (!log) {
      res.status(404).json({ ok: false, message: "없음" });
      return;
    }
    res.json({ ok: true, log });
  });

  const webOut = resolveWebOutDir();
  if (webOut) {
    console.log(`[intercom-server] serving web UI from ${webOut}`);
    console.log(`[intercom-server] caption store → ${config.captionStoreDir}`);
    console.log(
      `[intercom-server] join auth=${config.joinAuthMode} captionLogsPublic=${config.captionLogsPublic}`,
    );
    app.use(express.static(webOut, { index: "index.html", fallthrough: true }));
    app.get(/^(?!\/api\/|\/health$|\/socket\.io\/).*/, (_req, res) => {
      res.sendFile(path.join(webOut, "index.html"));
    });
  } else {
    console.log(`[intercom-server] caption store → ${config.captionStoreDir}`);
    console.log(
      `[intercom-server] join auth=${config.joinAuthMode} captionLogsPublic=${config.captionLogsPublic}`,
    );
    app.use((_req, res) => {
      res.status(404).json({ ok: false, message: "not found" });
    });
  }

  return app;
}
