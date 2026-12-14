"use client";

import { MACRO_LABELS, type MacroId } from "@intercom/types";

const MACROS = Object.keys(MACRO_LABELS) as MacroId[];

export function MacroBar({ onSend }: { onSend: (macroId: MacroId) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {MACROS.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => onSend(id)}
          className="rounded-xl border border-ink-line bg-ink-panel px-3 py-2 text-sm font-medium hover:border-ink-accent/60"
        >
          {MACRO_LABELS[id]}
        </button>
      ))}
    </div>
  );
}
