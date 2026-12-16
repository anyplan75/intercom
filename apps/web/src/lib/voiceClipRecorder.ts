import { VOICE_CLIP_MAX_MS, VOICE_CLIP_MIN_MS } from "@intercom/types";

function pickMimeType(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const t of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) {
      return t;
    }
  }
  return "audio/webm";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("오디오 인코딩 실패"));
    reader.onload = () => {
      const result = String(reader.result || "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

export interface RecordedClip {
  mimeType: string;
  durationMs: number;
  audioBase64: string;
}

export interface ClipPlayback {
  outboundTrack: MediaStreamTrack;
  stop: () => void;
  ended: Promise<void>;
}

/**
 * PTT/핸즈프리용 로컬 녹음기.
 * 동시 발화는 막지 않고, 끝난 클립만 방 큐로 올린다.
 */
export class VoiceClipRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private mimeType = pickMimeType();
  private onAutoStop: (() => void) | null = null;

  attach(stream: MediaStream): void {
    this.stream = stream;
  }

  setAutoStopHandler(handler: (() => void) | null): void {
    this.onAutoStop = handler;
  }

  get recording(): boolean {
    return this.recorder?.state === "recording";
  }

  start(): boolean {
    if (!this.stream || this.recording) return false;
    if (typeof MediaRecorder === "undefined") return false;
    this.chunks = [];
    this.mimeType = pickMimeType();
    try {
      this.recorder = new MediaRecorder(this.stream, { mimeType: this.mimeType });
    } catch {
      try {
        this.recorder = new MediaRecorder(this.stream);
        this.mimeType = this.recorder.mimeType || this.mimeType;
      } catch {
        return false;
      }
    }
    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
    };
    this.startedAt = Date.now();
    this.recorder.start(200);
    if (this.maxTimer) clearTimeout(this.maxTimer);
    this.maxTimer = setTimeout(() => {
      this.onAutoStop?.();
    }, VOICE_CLIP_MAX_MS);
    return true;
  }

  async stop(): Promise<RecordedClip | null> {
    if (this.maxTimer) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
    const rec = this.recorder;
    if (!rec || rec.state === "inactive") {
      this.recorder = null;
      return null;
    }
    const durationMs = Date.now() - this.startedAt;
    const blob = await new Promise<Blob | null>((resolve) => {
      rec.onstop = () => {
        const type = this.mimeType || "audio/webm";
        resolve(this.chunks.length ? new Blob(this.chunks, { type }) : null);
      };
      try {
        rec.stop();
      } catch {
        resolve(null);
      }
    });
    this.recorder = null;
    this.chunks = [];
    if (!blob || durationMs < VOICE_CLIP_MIN_MS) return null;
    const audioBase64 = await blobToBase64(blob);
    return {
      mimeType: blob.type || this.mimeType,
      durationMs: Math.min(VOICE_CLIP_MAX_MS, durationMs),
      audioBase64,
    };
  }
}

/** grant 클립 → WebRTC 송출용 트랙 */
export async function createClipPlayback(
  audioBase64: string,
  mimeType: string,
): Promise<ClipPlayback> {
  const binary = atob(audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: mimeType || "audio/webm" });

  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  if (ctx.state === "suspended") await ctx.resume();

  const arrayBuf = await blob.arrayBuffer();
  const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
  const source = ctx.createBufferSource();
  source.buffer = audioBuf;
  const dest = ctx.createMediaStreamDestination();
  source.connect(dest);
  const outboundTrack = dest.stream.getAudioTracks()[0]!;

  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    try {
      source.stop();
    } catch {
      /* ignore */
    }
    outboundTrack.stop();
    void ctx.close();
  };

  const ended = new Promise<void>((resolve) => {
    source.onended = () => {
      stop();
      resolve();
    };
    source.start(0);
  });

  return { outboundTrack, stop, ended };
}
