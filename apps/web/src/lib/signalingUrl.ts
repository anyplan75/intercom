/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 시그널링 URL — 하드코딩 Funnel/LAN IP 없음. env 또는 자동 감지.
 */

/** 루프백·프라이빗(사설) IPv4 여부 */
export function isPrivateOrLocalHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h || h === "localhost" || h === "127.0.0.1" || h === "::1") return true;
  // RFC1918 + 링크 로컬
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  return false;
}

/**
 * 시그널링 서버 URL 기본값 (UI에 주소를 보여 주지 않고 씀)
 * 1) NEXT_PUBLIC_SIGNALING_URL (빌드 env — 외부 Funnel 등 짧은 기본 엔드포인트)
 * 2) 같은 출처(정적 서빙: Funnel 443 / LAN :3100)
 * 3) 로컬·프라이빗 호스트면 현재 호스트:3100
 * 4) 그 외·SSR: 빈 문자열. 화면에는 주소를 넣지 않음
 */
export function defaultSignalingUrl(): string {
  const fromEnv = (process.env.NEXT_PUBLIC_SIGNALING_URL || "").trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (typeof window === "undefined") return "";
  const { protocol, hostname, port, origin } = window.location;
  // 시그널링 서버가 웹 정적 파일도 같이 줄 때(같은 origin)
  if (port === "3100" || port === "443" || port === "") {
    return origin.replace(/\/$/, "");
  }
  if (isPrivateOrLocalHost(hostname)) {
    const wsProtocol = protocol === "https:" ? "https:" : "http:";
    return `${wsProtocol}//${hostname}:3100`;
  }
  // 공개 호스트인데 env가 없으면 같은 origin 시도 (풀 URL을 UI에 찍지 않음)
  return origin.replace(/\/$/, "");
}

export function iceConfigUrl(
  serverUrl: string,
  userId: string,
  joinToken?: string,
  roomId?: string,
): string {
  const base = serverUrl.replace(/\/$/, "");
  const params = new URLSearchParams();
  params.set("userId", userId);
  if (joinToken) params.set("joinToken", joinToken);
  if (roomId) params.set("roomId", roomId);
  return `${base}/api/ice-config?${params.toString()}`;
}

/** 계약 티어·기능 플래그 */
export function featuresUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/features`;
}

export function joinTokenUrl(serverUrl: string, roomId: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(roomId)}/join-token`;
}

/** 입장자: 방 번호 없이 초대 비밀번호만 */
export function joinTokenBySecretUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/join-token`;
}

/** 이름·전화번호·비밀번호 로그인 */
export function loginUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/login`;
}

/** 초대자: 방 초대 비밀번호 설정 + 티켓 */
export function hostRoomUrl(serverUrl: string, roomId: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(roomId)}/host`;
}

/** 호스트: 방 번호 없이 세션 시작 */
export function hostSessionUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/host`;
}

export function inviteStatusUrl(serverUrl: string, roomId: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(roomId)}/invite-status`;
}

/** 상황실 링크 발급 (관리자·초대 비밀번호) */
export function opsLinkUrl(serverUrl: string, roomId: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(roomId)}/ops-link`;
}

/** 상황실 링크 — 방 번호 없이 초대 비밀번호 */
export function opsLinkBySecretUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/ops-link`;
}

export function presetsMacrosUrl(serverUrl: string, role: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/presets/macros?role=${encodeURIComponent(role)}`;
}

export function presetsRolesUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/presets/roles`;
}

/** 총괄: 외부 연결 온오프 */
export function connectionsUrl(serverUrl: string, joinToken: string, roomId: string): string {
  const base = serverUrl.replace(/\/$/, "");
  const params = new URLSearchParams();
  params.set("joinToken", joinToken);
  params.set("roomId", roomId);
  return `${base}/api/connections?${params.toString()}`;
}
