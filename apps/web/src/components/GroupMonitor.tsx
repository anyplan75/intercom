"use client";

import { useMemo, useState } from "react";
import {
  CHANNEL_LABELS,
  ROLE_COLORS,
  ROLE_LABELS,
  ROLE_ORDER,
  type IntercomRole,
  type RoomParticipant,
} from "@intercom/types";

type MonitorFilter = "all" | IntercomRole;

function tallyClass(p: RoomParticipant): string {
  if (p.tally === "preview") return "tally-preview";
  if (p.tally === "program") return "tally-program";
  return "";
}

export function GroupMonitor({
  participants,
  selfPeerId,
  callFlashPeerId,
}: {
  participants: RoomParticipant[];
  selfPeerId: string;
  callFlashPeerId: string | null;
}) {
  const [filter, setFilter] = useState<MonitorFilter>("all");

  const grouped = useMemo(() => {
    const map = new Map<IntercomRole, RoomParticipant[]>();
    for (const role of ROLE_ORDER) map.set(role, []);
    for (const p of participants) {
      const list = map.get(p.role) || [];
      list.push(p);
      map.set(p.role, list);
    }
    return ROLE_ORDER.map((role) => ({
      role,
      peers: map.get(role) || [],
    })).filter((g) => filter === "all" || g.role === filter);
  }, [participants, filter]);

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/60 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">모니터</h2>
        <div className="flex flex-wrap gap-1">
          <FilterChip
            active={filter === "all"}
            label="전체"
            color="#94A3B8"
            onClick={() => setFilter("all")}
          />
          {ROLE_ORDER.map((role) => (
            <FilterChip
              key={role}
              active={filter === role}
              label={ROLE_LABELS[role]}
              color={ROLE_COLORS[role]}
              onClick={() => setFilter(role)}
            />
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {grouped.map(({ role, peers }) => (
          <div key={role}>
            <div className="mb-1.5 flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: ROLE_COLORS[role] }}
              />
              <p className="text-xs font-semibold" style={{ color: ROLE_COLORS[role] }}>
                {ROLE_LABELS[role]}
                <span className="ml-1 font-normal text-ink-muted">({peers.length})</span>
              </p>
            </div>
            {peers.length === 0 ? (
              <p className="pl-4 text-[11px] text-ink-muted">참가자 없음</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {peers.map((p) => (
                  <div
                    key={p.peerId}
                    className={`rounded-xl border bg-ink-bg px-3 py-2 ${tallyClass(p)} ${
                      callFlashPeerId === p.peerId ? "call-flash" : ""
                    }`}
                    style={{ borderColor: `${ROLE_COLORS[role]}66` }}
                  >
                    <p className="truncate text-sm font-medium">
                      {p.nickname}
                      {p.peerId === selfPeerId ? " (나)" : ""}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {CHANNEL_LABELS[p.channel] || p.channel}
                      {p.branchPath ? ` · ${p.branchPath}` : ""}
                      {p.role === "lead" && p.transmitScope === "teams"
                        ? " · →팀"
                        : p.role === "lead" && (p.transmitScope === "directors" || p.transmitTarget !== "all")
                          ? " · →감독"
                          : p.role === "mid" || p.role === "team"
                            ? " · →팀원"
                            : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function FilterChip({
  active,
  label,
  color,
  onClick,
}: {
  active: boolean;
  label: string;
  color: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg px-2 py-1 text-[11px] font-medium"
      style={
        active
          ? { backgroundColor: color, color: "#0D0F12" }
          : { backgroundColor: "#161A20", color: "#94A3B8", border: "1px solid #2A303C" }
      }
    >
      {label}
    </button>
  );
}
