"use client";

import {
  TRANSMIT_TARGET_LABELS,
  TRANSMIT_TARGET_ORDER,
  type TransmitTarget,
} from "@intercom/types";

export function TransmitTargetBar({
  value,
  onChange,
}: {
  value: TransmitTarget;
  onChange: (target: TransmitTarget) => void;
}) {
  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">송신 대상</h2>
        <span className="text-[11px] text-ink-muted">총괄 전용 — 음성·자막·상용구</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {TRANSMIT_TARGET_ORDER.map((target) => (
          <button
            key={target}
            type="button"
            onClick={() => onChange(target)}
            className={`rounded-xl px-3 py-2 text-sm font-medium ${
              value === target
                ? "bg-ink-accent text-white"
                : "border border-ink-line bg-ink-bg text-ink-text"
            }`}
          >
            {TRANSMIT_TARGET_LABELS[target]}
          </button>
        ))}
      </div>
    </section>
  );
}
