"use client";

export function LevelMeterView({ level }: { level: number }) {
  const pct = Math.max(0, Math.min(100, level));
  return (
    <div className="flex h-8 w-full items-center gap-2" aria-label={`마이크 레벨 ${pct}`}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-line/70">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-400 transition-[width] duration-75"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-8 text-right text-xs text-ink-muted">{pct}</span>
    </div>
  );
}
