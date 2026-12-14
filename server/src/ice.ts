import { createHmac } from "node:crypto";
import type { IceConfigResponse, IceServer } from "@intercom/types";
import { config } from "./config";

/**
 * coturn static-auth-secret 방식의 짧은 TURN 자격증명 만들기.
 * username = `${만료유닉스초}:${사용자식별}`
 * credential = base64(HMAC-SHA1(secret, username))
 */
export function buildIceConfig(userId = "intercom"): IceConfigResponse {
  const iceServers: IceServer[] = [
    {
      urls: config.stunUrls.length === 1 ? config.stunUrls[0]! : [...config.stunUrls],
    },
  ];

  if (!config.turnUrls.length || !config.turnSecret) {
    return { iceServers };
  }

  const expiresAt = Math.floor(Date.now() / 1000) + config.turnCredentialTtlSec;
  const username = `${expiresAt}:${userId}`;
  const credential = createHmac("sha1", config.turnSecret)
    .update(username)
    .digest("base64");

  iceServers.push({
    urls: config.turnUrls.length === 1 ? config.turnUrls[0]! : [...config.turnUrls],
    username,
    credential,
  });

  return { iceServers, expiresAt };
}
