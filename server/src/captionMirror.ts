/**
 * 외부 상황실(GPS Tracker 등) 자막 미러 — 계약용 자리.
 * 지금은 인터페이스·로그만. webhook/socket 실전송은 env 켠 뒤 붙인다.
 */
import type {
  CaptionMirrorPublisher,
  ExternalCaptionMirrorEvent,
  ExternalCaptionMirrorInfo,
  ExternalCaptionMirrorMode,
  IntercomRole,
} from "@intercom/types";
import { config } from "./config";

function resolveMode(): ExternalCaptionMirrorMode {
  const raw = (process.env.CAPTION_MIRROR_MODE || "").trim().toLowerCase();
  if (raw === "webhook" || raw === "socket" || raw === "both") return raw;
  // URL만 있으면 webhook으로 간주(아직 실전송은 no-op에 가깝게)
  if (config.captionMirrorWebhookUrl) return "webhook";
  return "off";
}

export function getExternalMirrorInfo(): ExternalCaptionMirrorInfo {
  return {
    available: true,
    mode: resolveMode(),
    webhookConfigured: Boolean(config.captionMirrorWebhookUrl),
    socketNamespace: "/mirror",
    socketEvent: "intercom:caption_mirror",
    schemaVersion: 1,
  };
}

export function buildCaptionMirrorEvent(input: {
  roomId: string;
  fromPeerId: string;
  nickname: string;
  role: IntercomRole;
  branchPath: string;
  text: string;
  interim: boolean;
  at?: string;
}): ExternalCaptionMirrorEvent {
  return {
    schemaVersion: 1,
    source: "intercom",
    event: "caption_mirror",
    roomId: input.roomId,
    at: input.at || new Date().toISOString(),
    caption: {
      fromPeerId: input.fromPeerId,
      nickname: input.nickname,
      role: input.role,
      branchPath: input.branchPath || "",
      text: input.text,
      interim: input.interim,
    },
  };
}

/**
 * 기본 퍼블리셔 — 실전송 전까지 로그(디버그)만.
 * CAPTION_MIRROR_WEBHOOK_URL 이 있어도 지금은 POST 하지 않음(계약·연동 구현 자리).
 */
class StubCaptionMirrorPublisher implements CaptionMirrorPublisher {
  publish(event: ExternalCaptionMirrorEvent): void {
    const mode = resolveMode();
    if (mode === "off") return;
    // 자리만: 이후 webhook fetch / io.of("/mirror").emit 연결
    if (process.env.CAPTION_MIRROR_DEBUG === "1") {
      console.log(
        `[intercom-mirror] ${mode} room=${event.roomId} interim=${event.caption.interim} text=${event.caption.text.slice(0, 40)}`,
      );
    }
  }
}

let publisher: CaptionMirrorPublisher = new StubCaptionMirrorPublisher();

/** 테스트·다른 프로젝트 연동 시 교체 */
export function setCaptionMirrorPublisher(next: CaptionMirrorPublisher): void {
  publisher = next;
}

export function publishCaptionMirror(event: ExternalCaptionMirrorEvent): void {
  try {
    void publisher.publish(event);
  } catch (err) {
    console.warn("[intercom-mirror] publish failed", err);
  }
}
