"use client";

import {
  LINKED_CONNECTION_OPTIONS,
  type ConnectionFlags,
} from "@intercom/types";

export function ConnectionToggles({
  flags,
  busy,
  onToggle,
}: {
  flags: ConnectionFlags;
  busy?: boolean;
  onToggle: (flag: keyof ConnectionFlags, on: boolean) => void;
}) {
  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <h2 className="mb-1 text-sm font-medium">연결 온오프</h2>
      <p className="mb-2 text-[11px] text-ink-muted">
        끄면 해당 연결이 스마트컴에 붙지 않습니다. 총괄만 바꿀 수 있습니다.
      </p>
      <div className="space-y-1.5">
        {LINKED_CONNECTION_OPTIONS.map((opt) => {
          const on = flags[opt.flag] !== false;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={busy}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold disabled:opacity-50 ${
                on ? "bg-emerald-600 text-white" : "border border-ink-line bg-ink-bg text-ink-muted"
              }`}
              onClick={() => onToggle(opt.flag, !on)}
            >
              <span>{opt.label}</span>
              <span>{on ? "켜짐" : "꺼짐"}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
