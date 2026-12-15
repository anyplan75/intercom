/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * peerId 로컬 보관 — 웹은 OS Keychain이 없어 session 스코프 XOR 래핑 + localStorage.
 * (네이티브는 Keychain / EncryptedSharedPreferences 사용)
 */
const KEY = "intercom.peerId.v2";
const LEGACY_KEY = "intercom.peerId";

function wrap(id: string): string {
  // 평문 UUID 직접 노출을 줄이기 위한 가벼운 난독(비밀 보관 아님)
  const key = "intercom-peer";
  const bytes = Array.from(id).map((ch, i) =>
    ch.charCodeAt(0) ^ key.charCodeAt(i % key.length),
  );
  return btoa(String.fromCharCode(...bytes));
}

function unwrap(raw: string): string | null {
  try {
    const bin = atob(raw);
    const key = "intercom-peer";
    return Array.from(bin)
      .map((ch, i) =>
        String.fromCharCode(ch.charCodeAt(0) ^ key.charCodeAt(i % key.length)),
      )
      .join("");
  } catch {
    return null;
  }
}

export function loadOrCreatePeerId(): string {
  if (typeof window === "undefined") return crypto.randomUUID();
  const wrapped = localStorage.getItem(KEY);
  if (wrapped) {
    const id = unwrap(wrapped);
    if (id && id.length >= 8) return id;
  }
  // 구버전 평문 마이그레이션
  const legacy = localStorage.getItem(LEGACY_KEY);
  if (legacy && legacy.length >= 8) {
    localStorage.setItem(KEY, wrap(legacy));
    localStorage.removeItem(LEGACY_KEY);
    return legacy;
  }
  const id = crypto.randomUUID();
  localStorage.setItem(KEY, wrap(id));
  return id;
}
