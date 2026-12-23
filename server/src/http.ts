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
import { loginOrRegister } from "./accounts";
import {
  connectionDenied,
  getConnectionFlags,
  resolveJoinSource,
  setConnectionFlags,
} from "./connections";
import {
  mergeConnectionFlags,
  type ConnectionFlags,
} from "@intercom/types";

function sourceFromReq(req: express.Request): ReturnType<typeof resolveJoinSource> {
  const body = (req.body || {}) as { source?: unknown };
  const q = typeof req.query.source === "string" ? req.query.source : "";
  return resolveJoinSource(body.source, req.header("x-intercom-source"), q);
}

function rejectDisabledConnection(
  res: express.Response,
  roomId: string | undefined,
  source: ReturnType<typeof resolveJoinSource>,
): boolean {
  if (!roomId) return false;
  const denied = connectionDenied(roomId, source);
  if (!denied) return false;
  res.status(403).json({
    ok: false,
    code: denied.code,
    message: denied.message,
  });
  return true;
}

function hostRoomFromJoinToken(req: express.Request):
  | { ok: true; roomId: string }
  | { ok: false; status: number; code: string; message: string } {
  const bodyToken =
    typeof (req.body as { joinToken?: unknown } | undefined)?.joinToken === "string"
      ? String((req.body as { joinToken?: string }).joinToken).trim()
      : "";
  const token = joinTokenFromReq(req) || bodyToken || undefined;
  const roomHint =
    typeof req.query.roomId === "string"
      ? req.query.roomId
      : typeof (req.body as { roomId?: unknown } | undefined)?.roomId === "string"
        ? String((req.body as { roomId?: string }).roomId)
        : undefined;
  const verified = verifyJoinToken(token, roomHint);
  if (!verified.ok) {
    return { ok: false, status: 401, code: verified.code, message: verified.message };
  }
  if (verified.claims.via !== "host") {
    return {
      ok: false,
      status: 403,
      code: "lead_required",
      message: "연결 설정은 총괄만 바꿀 수 있습니다",
    };
  }
  return { ok: true, roomId: verified.claims.roomId };
}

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
      if (rejectDisabledConnection(res, result.roomId, sourceFromReq(req))) return;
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
    if (rejectDisabledConnection(res, result.roomId, sourceFromReq(req))) return;
    res.json({
      ok: true,
      token: result.token,
      exp: result.exp,
      roomId: result.roomId,
    });
  });

  /** 총괄: 외부 연결 온오프 조회 */
  app.get("/api/connections", (req, res) => {
    const host = hostRoomFromJoinToken(req);
    if (!host.ok) {
      res.status(host.status).json({ ok: false, code: host.code, message: host.message });
      return;
    }
    res.json({ ok: true, roomId: host.roomId, connections: getConnectionFlags(host.roomId) });
  });

  /** 총괄: 외부 연결 온오프 변경. 끄면 해당 이름표 입장을 막고 붙어 있던 연결을 끊음 */
  app.post("/api/connections", (req, res) => {
    const host = hostRoomFromJoinToken(req);
    if (!host.ok) {
      res.status(host.status).json({ ok: false, code: host.code, message: host.message });
      return;
    }
    const body = (req.body || {}) as Partial<ConnectionFlags> & {
      connections?: Partial<ConnectionFlags>;
    };
    const rawPatch =
      body.connections && typeof body.connections === "object" ? body.connections : body;
    const connections = setConnectionFlags(
      host.roomId,
      mergeConnectionFlags(getConnectionFlags(host.roomId), rawPatch),
    );
    res.json({ ok: true, roomId: host.roomId, connections });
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
    if (rejectDisabledConnection(res, roomId.trim().toUpperCase(), sourceFromReq(req))) return;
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
