/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 이름·전화번호·비밀번호 로그인. 비밀번호는 서버로만 보내고 저장하지 않음.
 */
import type { LoginResponse } from "@intercom/types";
import { loginUrl } from "@/lib/signalingUrl";

export function digitsPhone(raw: string): string {
  return raw.replace(/\D/g, "");
}

export async function loginAccount(
  serverUrl: string,
  name: string,
  phone: string,
  password: string,
): Promise<LoginResponse> {
  const res = await fetch(loginUrl(serverUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: name.trim(),
      phone: digitsPhone(phone),
      password: password.trim(),
    }),
    signal: AbortSignal.timeout(12000),
  });
  const body = (await res.json().catch(() => ({}))) as
    | LoginResponse
    | { ok?: false; message?: string };
  if (!res.ok || !("token" in body) || !body.token) {
    throw new Error(
      ("message" in body && body.message) || "이름·전화번호·비밀번호를 확인하세요",
    );
  }
  return body;
}
