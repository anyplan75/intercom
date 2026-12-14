/** 시그널링 서버 URL 기본값: env → 현재 호스트:3100 */
export function defaultSignalingUrl(): string {
  const fromEnv = (process.env.NEXT_PUBLIC_SIGNALING_URL || "").trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (typeof window === "undefined") return "http://127.0.0.1:3100";
  const { protocol, hostname } = window.location;
  const wsProtocol = protocol === "https:" ? "https:" : "http:";
  return `${wsProtocol}//${hostname}:3100`;
}

export function iceConfigUrl(serverUrl: string, userId: string): string {
  const base = serverUrl.replace(/\/$/, "");
  const q = encodeURIComponent(userId);
  return `${base}/api/ice-config?userId=${q}`;
}
