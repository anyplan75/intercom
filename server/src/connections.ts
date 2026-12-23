/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 방별 외부 연결 온오프 — 총괄만 바꿈. 기본은 모두 켜짐.
 */
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CONNECTION_FLAGS,
  isLinkedConnectionEnabled,
  linkedConnectionLabel,
  mergeConnectionFlags,
  normalizeClientSource,
  type ConnectionFlags,
  type IntercomClientSource,
  type LinkedConnectionId,
} from "@intercom/types";
import { config } from "./config";

const memory = new Map<string, ConnectionFlags>();

type FlagsListener = (roomId: string, flags: ConnectionFlags) => void;
let flagsListener: FlagsListener | null = null;

export function setConnectionFlagsListener(listener: FlagsListener | null): void {
  flagsListener = listener;
}

function storeDir(): string {
  return config.connectionStoreDir;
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

function loadFromDisk(roomId: string): ConnectionFlags | null {
  try {
    const fp = filePath(roomId);
    if (!fs.existsSync(fp)) return null;
    const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as Partial<ConnectionFlags>;
    return mergeConnectionFlags(DEFAULT_CONNECTION_FLAGS, raw);
  } catch {
    return null;
  }
}

function saveToDisk(roomId: string, flags: ConnectionFlags): void {
  ensureDir();
  fs.writeFileSync(filePath(roomId), JSON.stringify(flags, null, 2), "utf8");
}

function deleteFromDisk(roomId: string): void {
  try {
    const fp = filePath(roomId);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {
    /* ignore */
  }
}

export function getConnectionFlags(roomId: string): ConnectionFlags {
  const rid = roomId.trim().toUpperCase();
  const mem = memory.get(rid);
  if (mem) return { ...mem };
  const disk = loadFromDisk(rid);
  if (disk) {
    memory.set(rid, disk);
    return { ...disk };
  }
  return { ...DEFAULT_CONNECTION_FLAGS };
}

export function setConnectionFlags(
  roomId: string,
  patch: Partial<ConnectionFlags>,
): ConnectionFlags {
  const rid = roomId.trim().toUpperCase();
  const next = mergeConnectionFlags(getConnectionFlags(rid), patch);
  memory.set(rid, next);
  saveToDisk(rid, next);
  flagsListener?.(rid, { ...next });
  return { ...next };
}

export function clearConnectionFlags(roomId: string): void {
  const rid = roomId.trim().toUpperCase();
  memory.delete(rid);
  deleteFromDisk(rid);
}

export function resolveJoinSource(
  ...candidates: unknown[]
): IntercomClientSource | null {
  for (const candidate of candidates) {
    const source = normalizeClientSource(candidate);
    if (source) return source;
  }
  return null;
}

export function connectionDenied(
  roomId: string,
  source: IntercomClientSource | null,
): { code: "connection_disabled"; message: string; source: LinkedConnectionId } | null {
  if (!source || source === "smartcomm") return null;
  const flags = getConnectionFlags(roomId);
  if (isLinkedConnectionEnabled(flags, source)) return null;
  return {
    code: "connection_disabled",
    message: `총괄이 ${linkedConnectionLabel(source)} 연결을 꺼 두었습니다`,
    source,
  };
}
