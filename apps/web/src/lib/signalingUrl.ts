/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 시그널링 URL — 하드코딩 Funnel 없음. env 또는 같은 출처/LAN만.
 */

/**
 * 시그널링 서버 URL 기본값
 * 1) NEXT_PUBLIC_SIGNALING_URL (빌드/런타임 env)
 * 2) 웹이 시그널링과 같은 출처면 origin (Funnel 443 / LAN :3100 정적 서빙)
 * 3) LAN 개발: 현재 호스트:3100
 * 4) SSR/알 수 없음: 빈 문자열 (폼에서 직접 입력)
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
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    /^\d+\.\d+\.\d+\.\d+$/.test(hostname)
  ) {
    const wsProtocol = protocol === "https:" ? "https:" : "http:";
    return `${wsProtocol}//${hostname}:3100`;
  }
  // 공개 호스트인데 env가 없으면 같은 origin 시도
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

/** 초대자: 방 초대 비밀번호 설정 + 티켓 */
export function hostRoomUrl(serverUrl: string, roomId: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(roomId)}/host`;
}

export function inviteStatusUrl(serverUrl: string, roomId: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(roomId)}/invite-status`;
}

export function presetsMacrosUrl(serverUrl: string, role: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/presets/macros?role=${encodeURIComponent(role)}`;
}

export function presetsRolesUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/$/, "")}/api/presets/roles`;
}
