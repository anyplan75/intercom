"use client";

import { ROLE_LABELS, type VoiceQueueStateBroadcast } from "@intercom/types";

export function VoiceQueueBar({
  queue,
  selfPeerId,
  myPosition,
  onCancel,
}: {
  queue: VoiceQueueStateBroadcast | null;
  selfPeerId: string;
  myPosition: number | null;
  onCancel: (clipId: string) => void;
}) {
  if (!queue) return null;
  const hasAnything = queue.playing || queue.waiting.length > 0;
  if (!hasAnything && myPosition == null) return null;

  const myWaiting = queue.waiting.filter((c) => c.fromPeerId === selfPeerId);

  return (
    <section className="shrink-0 rounded-2xl border border-ink-line bg-ink-panel/80 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {queue.playing ? (
          <span className="rounded-lg bg-emerald-500/20 px-2 py-1 font-semibold text-emerald-300">
            송출 중 · {queue.playing.nickname}
            {queue.playing.priority ? " (총괄)" : ""}
          </span>
        ) : (
          <span className="text-ink-muted">송출 대기열 비어 있음</span>
        )}
        {myPosition === 0 ? (
          <span className="rounded-lg bg-ink-accent/30 px-2 py-1 font-semibold">내 클립 송출 중</span>
        ) : myPosition != null ? (
          <span className="rounded-lg bg-amber-500/20 px-2 py-1 font-semibold text-amber-200">
            내 대기 {myPosition}번째
          </span>
        ) : null}
        {queue.waiting.length > 0 ? (
          <span className="text-ink-muted">대기 {queue.waiting.length}명</span>
        ) : null}
      </div>

      {queue.waiting.length > 0 ? (
        <ul className="mt-1.5 max-h-20 space-y-1 overflow-y-auto text-[11px] text-ink-muted">
          {queue.waiting.slice(0, 8).map((item) => (
            <li key={item.clipId} className="flex items-center justify-between gap-2">
              <span>
                {item.position}. {item.nickname} · {ROLE_LABELS[item.role]}
                {item.priority ? " · 우선" : ""} · {Math.round(item.durationMs / 1000)}초
              </span>
              {item.fromPeerId === selfPeerId ? (
                <button
                  type="button"
                  className="rounded-md border border-ink-line px-1.5 py-0.5 text-[10px] text-ink-text"
                  onClick={() => onCancel(item.clipId)}
                >
                  취소
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {myWaiting.length > 1 ? (
        <p className="mt-1 text-[10px] text-ink-muted">
          내 대기 클립 {myWaiting.length}개 — 오래된 것부터 취소할 수 있습니다.
        </p>
      ) : null}
    </section>
  );
}
