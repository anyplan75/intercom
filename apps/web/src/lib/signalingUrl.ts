/**
 * 시그널링 서버 URL 기본값
 * 1) NEXT_PUBLIC_SIGNALING_URL
 * 2) 웹이 시그널링과 같은 출처면 window (Funnel 443 / LAN :3100 정적 서빙)
 * 3) 맥미니 Tailscale Funnel 공개 URL
 * 4) LAN 개발: 현재 호스트:3100
 */
export const PUBLIC_SIGNALING_URL =
  "https://juns-macmini.tail894959.ts.net";

export function defaultSignalingUrl(): string {
  const fromEnv = (process.env.NEXT_PUBLIC_SIGNALING_URL || "").trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (typeof window === "undefined") return PUBLIC_SIGNALING_URL;
  const { protocol, hostname, port, origin } = window.location;
  // 시그널링 서버가 웹 정적 파일도 같이 줄 때(같은 origin)
  if (port === "3100" || port === "443" || port === "") {
    return origin.replace(/\/$/, "");
  }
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

/** 계약 티어·기능 플래그 */
export function featuresUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/features`;
}
