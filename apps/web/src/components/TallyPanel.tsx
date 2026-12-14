"use client";

import {
  ROLE_LABELS,
  isTallyTargetRole,
  type RoomParticipant,
  type TallyState,
} from "@intercom/types";

export function TallyPanel({
  participants,
  onSet,
}: {
  participants: RoomParticipant[];
  onSet: (peerId: string, tally: TallyState) => void;
}) {
  const videos = participants.filter((p) => isTallyTargetRole(p.role));

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <h2 className="mb-2 text-sm font-medium">탈리 패널</h2>
      {videos.length === 0 ? (
        <p className="text-xs text-ink-muted">영상 역할 참가자가 없습니다.</p>
      ) : (
        <ul className="space-y-2">
          {videos.map((p) => (
            <li
              key={p.peerId}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-line bg-ink-bg px-3 py-2 ${
                p.tally === "preview" ? "tally-preview" : p.tally === "program" ? "tally-program" : ""
              }`}
            >
              <div>
                <p className="text-sm font-medium">{p.nickname}</p>
                <p className="text-[11px] text-ink-muted">{ROLE_LABELS[p.role]}</p>
              </div>
              <div className="flex gap-1">
                {(["none", "preview", "program"] as TallyState[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onSet(p.peerId, t)}
                    className={`rounded-lg px-2 py-1 text-xs ${
                      p.tally === t
                        ? t === "preview"
                          ? "bg-emerald-600 text-white"
                          : t === "program"
                            ? "bg-rose-600 text-white"
                            : "bg-ink-line text-white"
                        : "bg-ink-panel text-ink-muted"
                    }`}
                  >
                    {t === "none" ? "OFF" : t === "preview" ? "PVW" : "PGM"}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
