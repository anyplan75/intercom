"use client";

export function AllCallBanner({
  active,
  canControl,
  onStart,
  onStop,
}: {
  active: boolean;
  canControl: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  if (!active && !canControl) return null;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 ${
        active
          ? "border border-rose-500/60 bg-rose-600/90 text-white"
          : "border border-ink-line bg-ink-panel text-ink-muted"
      }`}
    >
      <div>
        <p className="text-sm font-semibold">{active ? "ALL-CALL 진행 중" : "ALL-CALL"}</p>
        <p className="text-xs opacity-80">감독이 전 채널에 긴급 호출합니다</p>
      </div>
      {canControl ? (
        <button
          type="button"
          onClick={active ? onStop : onStart}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
            active ? "bg-white text-rose-700" : "bg-rose-600 text-white"
          }`}
        >
          {active ? "종료" : "시작"}
        </button>
      ) : null}
    </div>
  );
}
