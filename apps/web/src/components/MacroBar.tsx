"use client";

import { MACRO_LABELS, macrosForRole, type IntercomRole, type MacroId } from "@intercom/types";

export function MacroBar({
  role,
  onSend,
  compact = false,
}: {
  role: IntercomRole;
  onSend: (macroId: MacroId) => void;
  /** 폰 기본 화면용 — 제목 없이 한 줄 칩 */
  compact?: boolean;
}) {
  const macros = macrosForRole(role);

  if (compact) {
    return (
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {macros.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => onSend(id)}
            className="rounded-lg border border-ink-line bg-ink-panel px-2.5 py-1.5 text-xs font-semibold hover:border-ink-accent/60"
          >
            {MACRO_LABELS[id]}
          </button>
        ))}
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <h2 className="mb-2 text-sm font-medium">상용구</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {macros.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => onSend(id)}
            className="rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm font-medium hover:border-ink-accent/60"
          >
            {MACRO_LABELS[id]}
          </button>
        ))}
      </div>
    </section>
  );
}
