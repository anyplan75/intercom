import { randomUUID } from "node:crypto";
import {
  VOICE_CLIP_MAX_MS,
  VOICE_CLIP_MIN_MS,
  VOICE_QUEUE_MAX,
  canEnqueueVoice,
  type IntercomRole,
  type VoiceClipGrantBroadcast,
  type VoiceQueueItem,
  type VoiceQueueStateBroadcast,
} from "@intercom/types";

export interface StoredVoiceClip {
  clipId: string;
  roomId: string;
  fromPeerId: string;
  socketId: string;
  nickname: string;
  role: IntercomRole;
  durationMs: number;
  mimeType: string;
  audioBase64: string;
  priority: boolean;
  enqueuedAt: string;
}

interface RoomVoiceQueue {
  playing: StoredVoiceClip | null;
  waiting: StoredVoiceClip[];
  /** 재생 안전 타이머 — 클라 ended 누락 대비 */
  playTimer: ReturnType<typeof setTimeout> | null;
}

type QueueListener = (roomId: string, state: VoiceQueueStateBroadcast) => void;
type GrantListener = (socketId: string, grant: VoiceClipGrantBroadcast) => void;
type PlayingListener = (roomId: string, clip: StoredVoiceClip) => void;
type StopListener = (
  roomId: string,
  clipId: string,
  reason: "ended" | "cancelled" | "interrupted" | "left",
) => void;

function toItem(clip: StoredVoiceClip, position: number): VoiceQueueItem {
  return {
    clipId: clip.clipId,
    fromPeerId: clip.fromPeerId,
    nickname: clip.nickname,
    role: clip.role,
    durationMs: clip.durationMs,
    priority: clip.priority,
    enqueuedAt: clip.enqueuedAt,
    position,
  };
}

function toState(roomId: string, q: RoomVoiceQueue): VoiceQueueStateBroadcast {
  return {
    roomId,
    playing: q.playing ? toItem(q.playing, 0) : null,
    waiting: q.waiting.map((c, i) => toItem(c, i + 1)),
  };
}

class VoiceQueueStore {
  private queues = new Map<string, RoomVoiceQueue>();
  private onState: QueueListener | null = null;
  private onGrant: GrantListener | null = null;
  private onPlaying: PlayingListener | null = null;
  private onStop: StopListener | null = null;

  setHandlers(handlers: {
    onState: QueueListener;
    onGrant: GrantListener;
    onPlaying: PlayingListener;
    onStop: StopListener;
  }): void {
    this.onState = handlers.onState;
    this.onGrant = handlers.onGrant;
    this.onPlaying = handlers.onPlaying;
    this.onStop = handlers.onStop;
  }

  private getOrCreate(roomId: string): RoomVoiceQueue {
    let q = this.queues.get(roomId);
    if (!q) {
      q = { playing: null, waiting: [], playTimer: null };
      this.queues.set(roomId, q);
    }
    return q;
  }

  private emitState(roomId: string): void {
    const q = this.queues.get(roomId);
    if (!q || !this.onState) return;
    this.onState(roomId, toState(roomId, q));
  }

  getState(roomId: string): VoiceQueueStateBroadcast {
    const q = this.getOrCreate(roomId);
    return toState(roomId, q);
  }

  /**
   * 클립 등록. 총괄(priority)이면 대기열 맨 앞 + 현재 재생 중단.
   */
  enqueue(input: {
    roomId: string;
    peer: {
      peerId: string;
      socketId: string;
      nickname: string;
      role: IntercomRole;
      voiceAccess: "voice" | "caption";
      muted: boolean;
    };
    mimeType: string;
    durationMs: number;
    audioBase64: string;
  }):
    | { ok: true; clipId: string; state: VoiceQueueStateBroadcast }
    | { ok: false; code: string; message: string } {
    if (!canEnqueueVoice(input.peer)) {
      return { ok: false, code: "forbidden", message: "음성 송출 권한이 없습니다" };
    }
    const durationMs = Math.min(
      VOICE_CLIP_MAX_MS,
      Math.max(0, Math.floor(input.durationMs || 0)),
    );
    if (durationMs < VOICE_CLIP_MIN_MS) {
      return { ok: false, code: "too_short", message: "클립이 너무 짧습니다" };
    }
    if (!input.audioBase64 || input.audioBase64.length < 16) {
      return { ok: false, code: "bad_audio", message: "오디오가 없습니다" };
    }
    // ~1.5MB base64 상한 (짧은 opus/webm)
    if (input.audioBase64.length > 1_500_000) {
      return { ok: false, code: "too_large", message: "클립이 너무 큽니다" };
    }
    const mimeType = (input.mimeType || "audio/webm").slice(0, 80);
    const q = this.getOrCreate(input.roomId);
    if (q.waiting.length + (q.playing ? 1 : 0) >= VOICE_QUEUE_MAX) {
      return { ok: false, code: "queue_full", message: "대기열이 가득 찼습니다" };
    }

    const priority = input.peer.role === "lead";
    const clip: StoredVoiceClip = {
      clipId: randomUUID(),
      roomId: input.roomId,
      fromPeerId: input.peer.peerId,
      socketId: input.peer.socketId,
      nickname: input.peer.nickname,
      role: input.peer.role,
      durationMs,
      mimeType,
      audioBase64: input.audioBase64,
      priority,
      enqueuedAt: new Date().toISOString(),
    };

    if (priority) {
      // 총괄 끼어들기: 현재 재생 중단 후 맨 앞
      if (q.playing) {
        this.stopPlaying(input.roomId, "interrupted");
      }
      q.waiting.unshift(clip);
    } else {
      q.waiting.push(clip);
    }

    this.emitState(input.roomId);
    this.tryAdvance(input.roomId);
    return { ok: true, clipId: clip.clipId, state: this.getState(input.roomId) };
  }

  cancel(
    roomId: string,
    clipId: string,
    byPeerId: string,
    isLead: boolean,
  ): { ok: true; state: VoiceQueueStateBroadcast } | { ok: false; code: string; message: string } {
    const q = this.queues.get(roomId);
    if (!q) return { ok: false, code: "missing", message: "큐가 없습니다" };

    if (q.playing?.clipId === clipId) {
      if (q.playing.fromPeerId !== byPeerId && !isLead) {
        return { ok: false, code: "forbidden", message: "재생 중 클립을 취소할 수 없습니다" };
      }
      this.stopPlaying(roomId, "cancelled");
      this.tryAdvance(roomId);
      return { ok: true, state: this.getState(roomId) };
    }

    const idx = q.waiting.findIndex((c) => c.clipId === clipId);
    if (idx < 0) return { ok: false, code: "missing", message: "대기 클립이 없습니다" };
    const clip = q.waiting[idx]!;
    if (clip.fromPeerId !== byPeerId && !isLead) {
      return { ok: false, code: "forbidden", message: "다른 사람 대기 클립은 취소할 수 없습니다" };
    }
    q.waiting.splice(idx, 1);
    this.onStop?.(roomId, clipId, "cancelled");
    this.emitState(roomId);
    return { ok: true, state: this.getState(roomId) };
  }

  /** 발신자가 송출 끝냄 */
  ended(roomId: string, clipId: string, byPeerId: string): void {
    const q = this.queues.get(roomId);
    if (!q?.playing || q.playing.clipId !== clipId) return;
    if (q.playing.fromPeerId !== byPeerId) return;
    this.stopPlaying(roomId, "ended");
    this.tryAdvance(roomId);
  }

  /** 퇴장 시 해당 피어 클립 정리 */
  peerLeft(roomId: string, peerId: string): void {
    const q = this.queues.get(roomId);
    if (!q) return;
    const before = q.waiting.length;
    q.waiting = q.waiting.filter((c) => c.fromPeerId !== peerId);
    if (q.waiting.length !== before) this.emitState(roomId);
    if (q.playing?.fromPeerId === peerId) {
      this.stopPlaying(roomId, "left");
      this.tryAdvance(roomId);
    }
  }

  clearRoom(roomId: string): void {
    const q = this.queues.get(roomId);
    if (!q) return;
    if (q.playTimer) clearTimeout(q.playTimer);
    this.queues.delete(roomId);
  }

  private stopPlaying(
    roomId: string,
    reason: "ended" | "cancelled" | "interrupted" | "left",
  ): void {
    const q = this.queues.get(roomId);
    if (!q?.playing) return;
    const clipId = q.playing.clipId;
    if (q.playTimer) {
      clearTimeout(q.playTimer);
      q.playTimer = null;
    }
    q.playing = null;
    this.onStop?.(roomId, clipId, reason);
    this.emitState(roomId);
  }

  private tryAdvance(roomId: string): void {
    const q = this.queues.get(roomId);
    if (!q || q.playing) return;
    const next = q.waiting.shift();
    if (!next) {
      this.emitState(roomId);
      return;
    }
    q.playing = next;
    this.emitState(roomId);
    this.onGrant?.(next.socketId, {
      clipId: next.clipId,
      mimeType: next.mimeType,
      durationMs: next.durationMs,
      audioBase64: next.audioBase64,
    });
    this.onPlaying?.(roomId, next);

    // 클라 ended 누락 시 길이+여유로 슬롯 회수
    const safetyMs = next.durationMs + 1500;
    q.playTimer = setTimeout(() => {
      const cur = this.queues.get(roomId);
      if (!cur?.playing || cur.playing.clipId !== next.clipId) return;
      this.stopPlaying(roomId, "ended");
      this.tryAdvance(roomId);
    }, safetyMs);
  }
}

export const voiceQueue = new VoiceQueueStore();
