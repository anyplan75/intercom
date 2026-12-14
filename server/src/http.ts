import express from "express";
import cors from "cors";
import type { HealthResponse } from "@intercom/types";
import { config } from "./config";
import { buildIceConfig } from "./ice";
import { rooms } from "./rooms";

const startedAt = Date.now();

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

  app.use((_req, res) => {
    res.status(404).json({ ok: false, message: "not found" });
  });

  return app;
}
