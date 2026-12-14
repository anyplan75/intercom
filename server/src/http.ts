import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import type { FeaturesResponse, HealthResponse } from "@intercom/types";
import { getExternalMirrorInfo } from "./captionMirror";
import { captionStore } from "./captionStore";
import { config } from "./config";
import { buildIceConfig } from "./ice";
import { rooms } from "./rooms";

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

export function createHttpApp() {
  const app = express();

  const corsOptions: cors.CorsOptions =
    config.corsOrigin.length > 0
      ? { origin: config.corsOrigin, credentials: true }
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

  app.get("/api/ice-config", (req, res) => {
    const userId =
      typeof req.query.userId === "string" && req.query.userId.trim()
        ? req.query.userId.trim().slice(0, 64)
        : "intercom";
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

  /** 방 종료 자막 로그 목록 (저장 우선 — 최소 조회) */
  app.get("/api/caption-logs", (_req, res) => {
    res.json({ ok: true, logs: captionStore.list() });
  });

  app.get("/api/caption-logs/:id", (req, res) => {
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
    app.use(express.static(webOut, { index: "index.html", fallthrough: true }));
    app.get(/^(?!\/api\/|\/health$|\/socket\.io\/).*/, (_req, res) => {
      res.sendFile(path.join(webOut, "index.html"));
    });
  } else {
    console.log(`[intercom-server] caption store → ${config.captionStoreDir}`);
    app.use((_req, res) => {
      res.status(404).json({ ok: false, message: "not found" });
    });
  }

  return app;
}
