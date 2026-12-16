/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 호스트 재시작용 초대 비밀번호 — 평문 노출을 줄인 로컬 보관.
 */
const KEY = "intercom.hostInvite.v1";

function wrap(secret: string): string {
  const key = "intercom-host";
  const bytes = Array.from(secret).map((ch, i) =>
    ch.charCodeAt(0) ^ key.charCodeAt(i % key.length),
  );
  return btoa(String.fromCharCode(...bytes));
}

function unwrap(raw: string): string | null {
  try {
    const bin = atob(raw);
    const key = "intercom-host";
    return Array.from(bin)
      .map((ch, i) =>
        String.fromCharCode(ch.charCodeAt(0) ^ key.charCodeAt(i % key.length)),
      )
      .join("");
  } catch {
    return null;
  }
}

export function loadHostInviteSecret(): string {
  if (typeof window === "undefined") return "";
  const wrapped = window.localStorage.getItem(KEY);
  if (!wrapped) return "";
  return unwrap(wrapped)?.trim() || "";
}

export function saveHostInviteSecret(secret: string): void {
  if (typeof window === "undefined") return;
  const trimmed = secret.trim();
  if (trimmed.length < 4) {
    window.localStorage.removeItem(KEY);
    return;
  }
  window.localStorage.setItem(KEY, wrap(trimmed));
}

export function clearHostInviteSecret(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}
