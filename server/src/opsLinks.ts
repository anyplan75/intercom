/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 상황실(ops) 입장 링크 — 관리자/초대자가 발급한 토큰만 유효.
 * 평문 토큰은 응답으로만 주고, 디스크에는 해시만 둔다.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

interface OpsLinkRecord {
  roomId: string;
  /** sha256(token) hex */
  hash: string;
  exp: number;
  createdAt: string;
}

const memory = new Map<string, OpsLinkRecord>();

function storeDir(): string {
  return config.opsLinkStoreDir;
}

function filePath(roomId: string): string {
  const safe = roomId.replace(/[^A-Z0-9_-]/gi, "").slice(0, 32);
  return path.join(storeDir(), `${safe}.json`);
}

function ensureDir(): void {
  const dir = storeDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function loadFromDisk(roomId: string): OpsLinkRecord | null {
  try {
    const fp = filePath(roomId);
    if (!fs.existsSync(fp)) return null;
    const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as OpsLinkRecord;
    if (!raw?.hash || !raw?.roomId || typeof raw.exp !== "number") return null;
    return raw;
  } catch {
    return null;
  }
}

function saveToDisk(rec: OpsLinkRecord): void {
  ensureDir();
  fs.writeFileSync(filePath(rec.roomId), JSON.stringify(rec, null, 2), "utf8");
}

function getRecord(roomId: string): OpsLinkRecord | null {
  const rid = roomId.trim().toUpperCase();
  const mem = memory.get(rid);
  if (mem) return mem;
  const disk = loadFromDisk(rid);
  if (disk) memory.set(rid, disk);
  return disk;
}

function isExpired(rec: OpsLinkRecord): boolean {
  return rec.exp < Math.floor(Date.now() / 1000);
}

/** 방의 새 상황실 링크 토큰 발급(이전 토큰 무효화) */
export function mintOpsLink(roomId: string): {
  opsToken: string;
  exp: number;
  query: string;
} {
  const rid = roomId.trim().toUpperCase();
  const opsToken = randomBytes(24).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + config.opsLinkTtlSec;
  const rec: OpsLinkRecord = {
    roomId: rid,
    hash: hashToken(opsToken),
    exp,
    createdAt: new Date().toISOString(),
  };
  memory.set(rid, rec);
  saveToDisk(rec);
  return {
    opsToken,
    exp,
    query: `room=${encodeURIComponent(rid)}&ops=${encodeURIComponent(opsToken)}`,
  };
}

/** 상황실 토큰 검증 */
export function verifyOpsLink(roomId: string, opsToken: string): boolean {
  const rid = roomId.trim().toUpperCase();
  const token = (opsToken || "").trim();
  if (!rid || !token) return false;
  const rec = getRecord(rid);
  if (!rec || isExpired(rec)) return false;
  return safeEqualHex(rec.hash, hashToken(token));
}

export function opsLinkExists(roomId: string): boolean {
  const rec = getRecord(roomId);
  return Boolean(rec && !isExpired(rec));
}
