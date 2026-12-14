"use client";

import type { ConnectionBadge } from "@intercom/types";

const LABELS: Record<ConnectionBadge, string> = {
  local: "로컬 직통",
  relay: "외부 중계",
  reconnecting: "재연결 중",
};

const COLORS: Record<ConnectionBadge, string> = {
  local: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  relay: "bg-amber-500/20 text-amber-200 border-amber-500/40",
  reconnecting: "bg-rose-500/20 text-rose-200 border-rose-500/40",
};

export function ConnectionBadgeView({ badge }: { badge: ConnectionBadge }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${COLORS[badge]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          badge === "local" ? "bg-emerald-400" : badge === "relay" ? "bg-amber-300" : "bg-rose-300 animate-pulse"
        }`}
      />
      {LABELS[badge]}
    </span>
  );
}
