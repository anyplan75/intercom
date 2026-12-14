/**
 * 시그널링 서버 URL 기본값
 * 1) NEXT_PUBLIC_SIGNALING_URL
 * 2) 맥미니 Tailscale Funnel 공개 URL (집·외부 접속용)
 * 3) 현재 페이지 호스트:3100 (같은 LAN 개발)
 */
export const PUBLIC_SIGNALING_URL =
  "https://juns-macmini.tail894959.ts.net";

export function defaultSignalingUrl(): string {
  const fromEnv = (process.env.NEXT_PUBLIC_SIGNALING_URL || "").trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (typeof window === "undefined") return PUBLIC_SIGNALING_URL;
  const { protocol, hostname } = window.location;
  // Funnel 웹(:8443) 또는 게시 호스트에서는 공개 시그널링을 쓴다
  if (hostname === "localhost" || hostname === "127.0.0.1" || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    const wsProtocol = protocol === "https:" ? "https:" : "http:";
    return `${wsProtocol}//${hostname}:3100`;
  }
  return PUBLIC_SIGNALING_URL;
}

export function iceConfigUrl(serverUrl: string, userId: string): string {
  const base = serverUrl.replace(/\/$/, "");
  const q = encodeURIComponent(userId);
  return `${base}/api/ice-config?userId=${q}`;
}
