"use client";

import { MACRO_LABELS, macrosForRole, type IntercomRole, type MacroId } from "@intercom/types";

export function MacroBar({
  role,
  onSend,
}: {
  role: IntercomRole;
  onSend: (macroId: MacroId) => void;
}) {
  const macros = macrosForRole(role);

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <h2 className="mb-2 text-sm font-medium">상용구</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
