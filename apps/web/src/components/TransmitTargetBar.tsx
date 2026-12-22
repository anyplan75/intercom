"use client";

import {
  PERFORMANCE_DEPT_BY_SLOT,
  TRANSMIT_TARGET_LABELS,
  TRANSMIT_TARGET_ORDER,
  canSetCrossAllow,
  type PerformanceDeptSlot,
  type RoomParticipant,
  type TransmitScope,
  type TransmitTarget,
} from "@intercom/types";

const TEAM_SLOTS: PerformanceDeptSlot[] = [1, 2, 3, 4];

function teamLabel(slot: PerformanceDeptSlot): string {
  return PERFORMANCE_DEPT_BY_SLOT[slot].label.replace("감독", "팀");
}

function midSlot(path: string): number | null {
  const n = Number((path || "").split(".")[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function TransmitTargetBar({
  self,
  participants,
  roleTree,
  onLegacyChange,
  onScopeChange,
  onCrossAllow,
}: {
  self: RoomParticipant;
  participants: RoomParticipant[];
  roleTree: boolean;
  onLegacyChange: (target: TransmitTarget) => void;
  onScopeChange: (payload: {
    scope: TransmitScope;
    peerIds?: string[];
    teamSlots?: number[];
  }) => void;
  onCrossAllow: (peerId: string, allow: boolean) => void;
}) {
  if (!roleTree) {
    if (self.role !== "lead") return null;
    const value = self.transmitTarget || "all";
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
              onClick={() => onLegacyChange(target)}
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

  const selected = new Set(self.transmitPeerIds || []);
  const teamSlots = new Set(self.transmitTeamSlots || []);
  const mySlot = midSlot(self.branchPath);

  const directors = participants.filter((p) => p.role === "mid");
  const ownMembers = participants.filter((p) => {
    if (p.peerId === self.peerId) return false;
    if (p.role !== "crew" && p.role !== "team") return false;
    return mySlot != null && midSlot(p.branchPath) === mySlot;
  });
  const otherMembers = participants.filter((p) => {
    if (p.role !== "crew" && p.role !== "team") return false;
    const slot = midSlot(p.branchPath);
    return mySlot != null && slot != null && slot !== mySlot;
  });
  const otherDirectors = participants.filter((p) => {
    if (p.role !== "mid" && p.role !== "team") return false;
    const slot = midSlot(p.branchPath);
    return mySlot != null && slot != null && slot !== mySlot;
  });

  const togglePeer = (scope: TransmitScope, peerId: string) => {
    const next = new Set(self.transmitPeerIds || []);
    if (next.has(peerId)) next.delete(peerId);
    else next.add(peerId);
    onScopeChange({ scope, peerIds: [...next] });
  };

  const toggleSlot = (slot: number) => {
    const next = new Set(self.transmitTeamSlots || []);
    if (next.has(slot)) next.delete(slot);
    else next.add(slot);
    onScopeChange({ scope: "teams", teamSlots: [...next] });
  };

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">송신 대상</h2>
        <span className="text-[11px] text-ink-muted">자막·타이핑·상용구·음성</span>
      </div>

      {self.role === "lead" ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
                onClick={() =>
                onScopeChange({
                  scope: "directors",
                  peerIds:
                    self.transmitPeerIds?.length
                      ? self.transmitPeerIds
                      : directors.map((p) => p.peerId),
                })
              }
              className={`rounded-xl px-3 py-2 text-sm font-medium ${
                (self.transmitScope || "directors") === "directors"
                  ? "bg-ink-accent text-white"
                  : "border border-ink-line bg-ink-bg text-ink-text"
              }`}
            >
              감독
            </button>
            <button
              type="button"
              onClick={() =>
                onScopeChange({
                  scope: "teams",
                  teamSlots: self.transmitTeamSlots?.length
                    ? self.transmitTeamSlots
                    : TEAM_SLOTS,
                })
              }
              className={`rounded-xl px-3 py-2 text-sm font-medium ${
                self.transmitScope === "teams"
                  ? "bg-ink-accent text-white"
                  : "border border-ink-line bg-ink-bg text-ink-text"
              }`}
            >
              팀
            </button>
          </div>
          {(self.transmitScope || "directors") === "directors" ? (
            <div className="flex flex-wrap gap-1.5">
              {directors.length === 0 ? (
                <p className="text-[11px] text-ink-muted">입장한 감독이 없습니다</p>
              ) : (
                directors.map((p) => (
                  <button
                    key={p.peerId}
                    type="button"
                    onClick={() => togglePeer("directors", p.peerId)}
                    className={`rounded-xl px-3 py-2 text-sm font-medium ${
                      selected.has(p.peerId)
                        ? "bg-ink-accent text-white"
                        : "border border-ink-line bg-ink-bg text-ink-text"
                    }`}
                  >
                    {p.nickname}
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {TEAM_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => toggleSlot(slot)}
                  className={`rounded-xl px-3 py-2 text-sm font-medium ${
                    teamSlots.has(slot)
                      ? "bg-ink-accent text-white"
                      : "border border-ink-line bg-ink-bg text-ink-text"
                  }`}
                >
                  {teamLabel(slot)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {self.role === "mid" || self.role === "team" ? (
        <div className="space-y-2">
          <p className="text-[11px] text-ink-muted">내 팀원</p>
          <div className="flex flex-wrap gap-1.5">
            {ownMembers.length === 0 ? (
              <p className="text-[11px] text-ink-muted">입장한 팀원이 없습니다</p>
            ) : (
              ownMembers.map((p) => (
                <button
                  key={p.peerId}
                  type="button"
                  onClick={() => togglePeer("members", p.peerId)}
                  className={`rounded-xl px-3 py-2 text-sm font-medium ${
                    selected.has(p.peerId)
                      ? "bg-ink-accent text-white"
                      : "border border-ink-line bg-ink-bg text-ink-text"
                  }`}
                >
                  {p.nickname}
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}

      {canSetCrossAllow(self.role) ? (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-ink-muted">
            타 팀 소통 — 서로 허용해야 자막·타이핑·상용구·음성이 갑니다
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(self.role === "crew" ? otherDirectors : otherMembers).length === 0 ? (
              <p className="text-[11px] text-ink-muted">다른 팀 상대가 없습니다</p>
            ) : (
              (self.role === "crew" ? otherDirectors : otherMembers).map((p) => {
                const mine = (self.crossAllowPeerIds || []).includes(p.peerId);
                const theirs = (p.crossAllowPeerIds || []).includes(self.peerId);
                const both = mine && theirs;
                return (
                  <button
                    key={p.peerId}
                    type="button"
                    onClick={() => onCrossAllow(p.peerId, !mine)}
                    className={`rounded-xl px-3 py-2 text-left text-sm font-medium ${
                      both
                        ? "bg-ink-accent text-white"
                        : mine
                          ? "border border-amber-400/70 bg-ink-bg text-ink-text"
                          : "border border-ink-line bg-ink-bg text-ink-text"
                    }`}
                  >
                    {p.nickname}
                    <span className="ml-1 text-[10px] opacity-80">
                      {both ? "서로 허용" : mine ? "상대 대기" : theirs ? "상대 허용" : "허용"}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
