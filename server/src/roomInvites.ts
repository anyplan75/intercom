/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 방별 초대 비밀번호(해시) 저장 — 초대자가 정함. 평문 비밀은 디스크에 두지 않음.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

interface RoomInviteRecord {
  roomId: string;
  /** scrypt salt (hex) */
  salt: string;
  /** scrypt hash (hex) */
  hash: string;
  createdAt: string;
  updatedAt: string;
}

const memory = new Map<string, RoomInviteRecord>();

function storeDir(): string {
  return config.roomInviteStoreDir;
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

function hashSecret(secret: string, saltHex: string): string {
  const salt = Buffer.from(saltHex, "hex");
  return scryptSync(secret, salt, 32).toString("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function loadFromDisk(roomId: string): RoomInviteRecord | null {
  try {
    const fp = filePath(roomId);
    if (!fs.existsSync(fp)) return null;
    const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as RoomInviteRecord;
    if (!raw?.salt || !raw?.hash || !raw?.roomId) return null;
    return raw;
  } catch {
    return null;
  }
}

function saveToDisk(rec: RoomInviteRecord): void {
  ensureDir();
  fs.writeFileSync(filePath(rec.roomId), JSON.stringify(rec, null, 2), "utf8");
}

function deleteFromDisk(roomId: string): void {
  try {
    const fp = filePath(roomId);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {
    /* ignore */
  }
}

function getRecord(roomId: string): RoomInviteRecord | null {
  const rid = roomId.trim().toUpperCase();
  const mem = memory.get(rid);
  if (mem) return mem;
  const disk = loadFromDisk(rid);
  if (disk) {
    memory.set(rid, disk);
    return disk;
  }
  return null;
}

export function roomInviteExists(roomId: string): boolean {
  return getRecord(roomId) !== null;
}

/** 지금 초대 비밀번호가 정해진 방 번호. 로그인 입장에서 방을 고를 때 씀 */
export function listHostedRoomIds(): string[] {
  loadAllInvites();
  return [...memory.keys()].sort();
}

/** 디스크에 있는 방 초대를 메모리로 올림 — 비밀번호만으로 방을 찾을 때 씀 */
function loadAllInvites(): void {
  ensureDir();
  let names: string[] = [];
  try {
    names = fs.readdirSync(storeDir());
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const rid = name.slice(0, -5).trim().toUpperCase();
    if (rid) getRecord(rid);
  }
}

/**
 * 초대 비밀번호로 열린 방 목록.
 * 같은 비밀번호가 여러 방에 있으면 호출 쪽에서 고르게 함.
 */
export function findRoomIdsByInviteSecret(secret: string): string[] {
  const invite = secret.trim();
  if (invite.length < 4) return [];
  loadAllInvites();
  const matches: string[] = [];
  for (const rec of memory.values()) {
    if (verifyRoomInvite(rec.roomId, invite)) matches.push(rec.roomId);
  }
  return matches.sort();
}

/**
 * 초대 비밀번호로 열린 방을 찾음.
 * 같은 비밀번호가 여러 방에 있으면 null (입장 API는 목록을 따로 줌).
 */
export function findRoomIdByInviteSecret(secret: string): string | null {
  const matches = findRoomIdsByInviteSecret(secret);
  if (matches.length === 1) return matches[0]!;
  return null;
}

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomFromAlphabet(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length];
  }
  return out;
}

/** 아직 안 쓰는 내부 방 번호 */
export function allocateRoomId(): string {
  loadAllInvites();
  for (let i = 0; i < 40; i += 1) {
    const rid = randomFromAlphabet(6);
    if (!roomInviteExists(rid)) return rid;
  }
  return `R${Date.now().toString(36).toUpperCase()}`.slice(0, 12);
}

/** 다른 방과 겹치지 않는 초대 비밀번호 */
export function generateInviteSecret(): string {
  for (let i = 0; i < 40; i += 1) {
    const secret = randomFromAlphabet(6);
    if (findRoomIdsByInviteSecret(secret).length === 0) return secret;
  }
  return randomBytes(8).toString("hex");
}

export function verifyRoomInvite(roomId: string, secret: string): boolean {
  const rec = getRecord(roomId);
  if (!rec) return false;
  const invite = secret.trim();
  if (!invite) return false;
  const got = hashSecret(invite, rec.salt);
  return safeEqualHex(got, rec.hash);
}

/**
 * 초대자가 방 초대 비밀번호를 정함(최초) 또는 같은 비밀번호로 재확인.
 * - 없으면 생성
 * - 있으면 비밀번호 일치할 때만 성공
 */
export function hostSetOrVerifyInvite(
  roomId: string,
  secret: string,
):
  | { ok: true; created: boolean }
  | { ok: false; code: string; message: string } {
  const rid = roomId.trim().toUpperCase();
  if (!rid || rid.length > 32) {
    return { ok: false, code: "bad_room", message: "방 번호가 올바르지 않습니다" };
  }
  const invite = secret.trim();
  if (invite.length < 4 || invite.length > 128) {
    return {
      ok: false,
      code: "bad_invite_secret",
      message: "초대 비밀번호는 4~128자여야 합니다",
    };
  }

  const existing = getRecord(rid);
  if (!existing) {
    const taken = findRoomIdsByInviteSecret(invite).filter((id) => id !== rid);
    if (taken.length > 0) {
      return {
        ok: false,
        code: "invite_taken",
        message: "이 초대 비밀번호는 다른 열린 방에서 쓰고 있습니다",
      };
    }
    const salt = randomBytes(16).toString("hex");
    const hash = hashSecret(invite, salt);
    const now = new Date().toISOString();
    const rec: RoomInviteRecord = {
      roomId: rid,
      salt,
      hash,
      createdAt: now,
      updatedAt: now,
    };
    memory.set(rid, rec);
    saveToDisk(rec);
    return { ok: true, created: true };
  }

  if (!verifyRoomInvite(rid, invite)) {
    return {
      ok: false,
      code: "bad_invite",
      message: "이 방의 초대 비밀번호가 올바르지 않습니다",
    };
  }
  return { ok: true, created: false };
}

/** 방 비었을 때 초대 비번 제거 — 다음 초대자가 새로 정함 */
export function clearRoomInvite(roomId: string): void {
  const rid = roomId.trim().toUpperCase();
  memory.delete(rid);
  deleteFromDisk(rid);
}

/** 개발용 전역 폴백 검증 (상용 기본 off) */
export function verifyGlobalInviteFallback(secret: string): boolean {
  if (!config.allowGlobalInviteFallback || !config.roomInviteSecret) return false;
  const a = Buffer.from(createHash("sha256").update(secret.trim()).digest());
  const b = Buffer.from(createHash("sha256").update(config.roomInviteSecret).digest());
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
