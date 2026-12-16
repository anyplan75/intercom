/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 초대 QR·문자 링크 — 주소는 화면이 아니라 QR/공유 페이로드에만 넣음.
 */

export type ParsedInvite = {
  inviteSecret?: string;
  signalingUrl?: string;
  opsToken?: string;
  roomId?: string;
};

declare global {
  interface Window {
    intercomDesktop?: {
      platform: string;
      isDesktop: boolean;
      shareInvite?: (text: string) => Promise<boolean>;
    };
  }
}

/** QR·문자에 넣을 웹 입장 주소. Funnel 기본값은 빌드/현재 출처. */
export function inviteShareOrigin(fallbackServerUrl: string): string {
  if (typeof window !== "undefined") {
    const { protocol, port, origin } = window.location;
    if (port === "3100" || port === "443" || port === "") {
      return origin.replace(/\/$/, "");
    }
  }
  const fromEnv = (process.env.NEXT_PUBLIC_SIGNALING_URL || "").trim().replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  return fallbackServerUrl.replace(/\/$/, "");
}

export function buildInviteUrl(origin: string, inviteSecret: string): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/?k=${encodeURIComponent(inviteSecret.trim())}`;
}

export function parseInvitePayload(raw: string): ParsedInvite {
  const text = raw.trim();
  if (!text) return {};
  try {
    const url = new URL(text);
    const k = (url.searchParams.get("k") || url.searchParams.get("invite") || "").trim();
    const ops = (url.searchParams.get("ops") || "").trim();
    const room = (url.searchParams.get("room") || "").trim().toUpperCase();
    const signalingUrl = `${url.protocol}//${url.host}`.replace(/\/$/, "");
    return {
      inviteSecret: k || undefined,
      signalingUrl: url.protocol === "http:" || url.protocol === "https:" ? signalingUrl : undefined,
      opsToken: ops || undefined,
      roomId: room || undefined,
    };
  } catch {
    if (/^[A-Za-z0-9]{4,128}$/.test(text)) {
      return { inviteSecret: text };
    }
    return {};
  }
}

export async function shareInviteLink(inviteUrl: string): Promise<string> {
  const text = `스마트인터컴 입장 링크\n${inviteUrl}`;
  const desktop = typeof window !== "undefined" ? window.intercomDesktop : undefined;
  if (desktop?.shareInvite) {
    const ok = await desktop.shareInvite(text);
    if (ok) return "공유 창을 열었습니다.";
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "스마트인터컴", text: "스마트인터컴 입장", url: inviteUrl });
      return "공유 창을 열었습니다.";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "";
      }
    }
  }
  const sms = `sms:?&body=${encodeURIComponent(text)}`;
  try {
    window.location.href = sms;
    return "문자 앱을 열었습니다.";
  } catch {
    /* fall through */
  }
  try {
    await navigator.clipboard.writeText(inviteUrl);
    return "링크를 복사했습니다. 문자 앱에 붙여 넣으세요.";
  } catch {
    return "공유하지 못했습니다. 비밀번호를 직접 알려 주세요.";
  }
}
