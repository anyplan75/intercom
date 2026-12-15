import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

/** 한 줄 자막(확정) — 방 종료 시 파일로 저장 */
export interface CaptionRecord {
  roomId: string;
  peerId: string;
  nickname: string;
  role: string;
  text: string;
  /** ISO-8601 시각 */
  timestamp: string;
}

interface RoomCaptionBuffer {
  roomId: string;
  startedAt: string;
  lines: CaptionRecord[];
}

export interface CaptionLogSummary {
  id: string;
  roomId: string;
  startedAt: string;
  endedAt: string;
  count: number;
}

export interface CaptionLogFile {
  roomId: string;
  startedAt: string;
  endedAt: string;
  count: number;
  lines: CaptionRecord[];
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function safeIdPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
}

class CaptionStore {
  private buffers = new Map<string, RoomCaptionBuffer>();

  private storeDir(): string {
    return config.captionStoreDir;
  }

  /** 확정 자막·매크로 한 줄 기록 (interim 제외) */
  append(entry: Omit<CaptionRecord, "timestamp"> & { timestamp?: string }): void {
    const text = entry.text.trim();
    if (!text) return;
    const roomId = entry.roomId.trim().toUpperCase();
    if (!roomId) return;

    let buf = this.buffers.get(roomId);
    if (!buf) {
      buf = { roomId, startedAt: new Date().toISOString(), lines: [] };
      this.buffers.set(roomId, buf);
    }
    buf.lines.push({
      roomId,
      peerId: entry.peerId,
      nickname: entry.nickname,
      role: entry.role,
      text: text.slice(0, 500),
      timestamp: entry.timestamp || new Date().toISOString(),
    });
  }

  /**
   * 방 종료(마지막 참가자 퇴장) 시 디스크에 저장.
   * 저장된 파일 id를 반환. 줄이 없으면 null.
   */
  flushRoom(roomId: string): string | null {
    const key = roomId.trim().toUpperCase();
    const buf = this.buffers.get(key);
    this.buffers.delete(key);
    if (!buf || buf.lines.length === 0) return null;

    const endedAt = new Date().toISOString();
    const payload: CaptionLogFile = {
      roomId: buf.roomId,
      startedAt: buf.startedAt,
      endedAt,
      count: buf.lines.length,
      lines: buf.lines,
    };

    const dir = this.storeDir();
    ensureDir(dir);
    const id = `${safeIdPart(buf.roomId)}_${safeIdPart(buf.startedAt.replace(/[:.]/g, "-"))}`;
    const filePath = path.join(dir, `${id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), "utf8");
    console.log(
      `[intercom-server] caption log saved room=${buf.roomId} lines=${buf.lines.length} file=${filePath}`,
    );
    return id;
  }

  list(): CaptionLogSummary[] {
    const dir = this.storeDir();
    if (!fs.existsSync(dir)) return [];
    const out: CaptionLogSummary[] = [];
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".json")) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as CaptionLogFile;
        out.push({
          id: name.replace(/\.json$/, ""),
          roomId: raw.roomId,
          startedAt: raw.startedAt,
          endedAt: raw.endedAt,
          count: raw.count ?? raw.lines?.length ?? 0,
        });
      } catch {
        /* skip bad file */
      }
    }
    return out.sort((a, b) => b.endedAt.localeCompare(a.endedAt));
  }

  read(id: string): CaptionLogFile | null {
    const safe = safeIdPart(id);
    if (!safe || safe !== id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128)) {
      // allow original id chars that safeIdPart keeps
    }
    const filePath = path.join(this.storeDir(), `${id.replace(/[^a-zA-Z0-9_.-]/g, "")}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, "utf8")) as CaptionLogFile;
    } catch {
      return null;
    }
  }
}

export const captionStore = new CaptionStore();
