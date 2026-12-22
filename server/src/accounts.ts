/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 로그인 계정 — 이름·전화번호·비밀번호. 비밀번호는 해시만 저장.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

interface AccountRecord {
  phone: string;
  name: string;
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoginClaims {
  phone: string;
  name: string;
  exp: number;
}

const memory = new Map<string, AccountRecord>();

function storeDir(): string {
  return config.accountStoreDir;
}

function filePath(phone: string): string {
  return path.join(storeDir(), `${phone}.json`);
}

function ensureDir(): void {
  const dir = storeDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function hashSecret(secret: string, saltHex: string): string {
  return scryptSync(secret, Buffer.from(saltHex, "hex"), 32).toString("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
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
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

/** 숫자만 남긴 전화번호. 10~11자리가 아니면 null */
export function normalizePhone(raw: string | undefined | null): string | null {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 11) return null;
  return digits;
}

export function normalizePersonName(raw: string | undefined | null): string | null {
  const name = (raw || "").trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 40) return null;
  return name;
}

function load(phone: string): AccountRecord | null {
  const cached = memory.get(phone);
  if (cached) return cached;
  const file = filePath(phone);
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as AccountRecord;
    if (!parsed?.phone || !parsed.hash || !parsed.salt) return null;
    memory.set(phone, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function save(record: AccountRecord): void {
  ensureDir();
  memory.set(record.phone, record);
  fs.writeFileSync(filePath(record.phone), JSON.stringify(record), { mode: 0o600 });
}

export function upsertAccount(input: {
  name: string;
  phone: string;
  password: string;
  /** true면 기존 비밀번호를 덮어씀. 팀 구성에서 초기 비밀번호를 줄 때 */
  replacePassword?: boolean;
}): { ok: true; created: boolean } | { ok: false; code: string; message: string } {
  const phone = normalizePhone(input.phone);
  const name = normalizePersonName(input.name);
  const password = (input.password || "").trim();
  if (!phone) return { ok: false, code: "bad_phone", message: "전화번호는 숫자 10~11자리여야 합니다" };
  if (!name) return { ok: false, code: "bad_name", message: "이름을 입력하세요" };
  if (password.length < 4) {
    return { ok: false, code: "bad_password", message: "비밀번호는 4자 이상이어야 합니다" };
  }
  const prev = load(phone);
  const now = new Date().toISOString();
  if (!prev) {
    const salt = randomBytes(16).toString("hex");
    save({
      phone,
      name,
      salt,
      hash: hashSecret(password, salt),
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, created: true };
  }
  if (prev.name !== name && !input.replacePassword) {
    return { ok: false, code: "name_mismatch", message: "이름과 전화번호가 기존 계정과 다릅니다" };
  }
  if (input.replacePassword) {
    const salt = randomBytes(16).toString("hex");
    save({
      ...prev,
      name,
      salt,
      hash: hashSecret(password, salt),
      updatedAt: now,
    });
    return { ok: true, created: false };
  }
  if (prev.name !== name) {
    return { ok: false, code: "name_mismatch", message: "이름과 전화번호가 기존 계정과 다릅니다" };
  }
  return { ok: true, created: false };
}

export function mintLoginToken(phone: string, name: string): { token: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + config.loginTokenTtlSec;
  const payload = b64url(Buffer.from(JSON.stringify({ phone, name, exp }), "utf8"));
  const sig = b64url(createHmac("sha256", config.joinTokenSecret).update(payload).digest());
  return { token: `${payload}.${sig}`, exp };
}

export function verifyLoginToken(
  token: string | undefined | null,
): { ok: true; claims: LoginClaims } | { ok: false; code: string; message: string } {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return { ok: false, code: "missing_login", message: "로그인이 필요합니다" };
  }
  const [payload, sig] = token.split(".", 2);
  if (!payload || !sig) {
    return { ok: false, code: "bad_login", message: "로그인 정보가 올바르지 않습니다" };
  }
  const expected = b64url(
    createHmac("sha256", config.joinTokenSecret).update(payload).digest(),
  );
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, code: "bad_login", message: "로그인 정보가 올바르지 않습니다" };
  }
  try {
    const claims = JSON.parse(fromB64url(payload).toString("utf8")) as LoginClaims;
    if (!claims?.phone || !claims?.name || !claims?.exp) {
      return { ok: false, code: "bad_login", message: "로그인 정보가 올바르지 않습니다" };
    }
    if (claims.exp < Math.floor(Date.now() / 1000)) {
      return { ok: false, code: "login_expired", message: "로그인이 만료되었습니다. 다시 로그인하세요" };
    }
    return { ok: true, claims };
  } catch {
    return { ok: false, code: "bad_login", message: "로그인 정보가 올바르지 않습니다" };
  }
}

/** 첫 로그인은 계정을 만들고, 이후는 이름·전화번호·비밀번호가 맞아야 함 */
export function loginOrRegister(input: {
  name?: string;
  phone?: string;
  password?: string;
}):
  | { ok: true; token: string; exp: number; name: string; phone: string; created: boolean }
  | { ok: false; status: number; code: string; message: string } {
  const phone = normalizePhone(input.phone);
  const name = normalizePersonName(input.name);
  const password = (input.password || "").trim();
  if (!name) return { ok: false, status: 400, code: "bad_name", message: "이름을 입력하세요" };
  if (!phone) {
    return { ok: false, status: 400, code: "bad_phone", message: "전화번호는 숫자 10~11자리여야 합니다" };
  }
  if (password.length < 4) {
    return { ok: false, status: 400, code: "bad_password", message: "비밀번호는 4자 이상이어야 합니다" };
  }
  const prev = load(phone);
  if (!prev) {
    const created = upsertAccount({ name, phone, password });
    if (!created.ok) {
      return { ok: false, status: 400, code: created.code, message: created.message };
    }
    const minted = mintLoginToken(phone, name);
    return { ok: true, ...minted, name, phone, created: true };
  }
  if (prev.name !== name) {
    return { ok: false, status: 401, code: "login_failed", message: "이름·전화번호·비밀번호를 확인하세요" };
  }
  if (!safeEqualHex(hashSecret(password, prev.salt), prev.hash)) {
    return { ok: false, status: 401, code: "login_failed", message: "이름·전화번호·비밀번호를 확인하세요" };
  }
  const minted = mintLoginToken(phone, name);
  return { ok: true, ...minted, name, phone, created: false };
}
