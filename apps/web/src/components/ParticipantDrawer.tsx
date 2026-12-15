"use client";

import {
  CHANNEL_LABELS,
  ROLE_LABELS,
  isCrewRole,
  type ConnectionBadge,
  type RoomParticipant,
  type VoiceAccess,
} from "@intercom/types";
import { ConnectionBadgeView } from "./ConnectionBadgeView";

export function ParticipantDrawer({
  open,
  onClose,
  participants,
  selfPeerId,
  volumes,
  badges,
  callFlashPeerId,
  onVolume,
  onCall,
  canSetVoiceAccess = false,
  onVoiceAccess,
}: {
  open: boolean;
  onClose: () => void;
  participants: RoomParticipant[];
  selfPeerId: string;
  volumes: Record<string, number>;
  badges: Record<string, ConnectionBadge>;
  callFlashPeerId: string | null;
  onVolume: (peerId: string, volume: number) => void;
  onCall: (peerId: string) => void;
  canSetVoiceAccess?: boolean;
  onVoiceAccess?: (peerId: string, access: VoiceAccess) => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-ink-line bg-ink-bg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-ink-line px-4 py-3">
          <h2 className="text-base font-semibold">참가자</h2>
          <button type="button" className="text-sm text-ink-muted" onClick={onClose}>
            닫기
          </button>
        </div>
        <ul className="flex-1 space-y-3 overflow-y-auto p-4">
          {participants.map((p) => {
            const isSelf = p.peerId === selfPeerId;
            const flashing = callFlashPeerId === p.peerId;
            return (
              <li
                key={p.peerId}
                className={`rounded-2xl border border-ink-line bg-ink-panel p-3 ${
                  flashing ? "call-flash" : ""
                } ${
                  p.tally === "preview" ? "tally-preview" : p.tally === "program" ? "tally-program" : ""
                }`}
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {p.nickname}
                      {isSelf ? " (나)" : ""}
                      {p.isHost ? " · 호스트" : ""}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {ROLE_LABELS[p.role]} · {CHANNEL_LABELS[p.channel]}
                      {p.muted ? " · 뮤트" : ""}
                      {!isCrewRole(p.role)
                        ? p.voiceAccess === "voice"
                          ? " · 음성+자막"
                          : " · 자막만"
                        : ""}
                    </p>
                  </div>
                  {!isSelf && badges[p.peerId] ? (
                    <ConnectionBadgeView badge={badges[p.peerId]!} />
                  ) : null}
                </div>

                {!isSelf ? (
                  <div className="space-y-2">
                    {canSetVoiceAccess &&
                    p.role === "ops" &&
                    onVoiceAccess ? (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${
                            p.voiceAccess === "voice"
                              ? "bg-ink-accent text-white"
                              : "border border-ink-line"
                          }`}
                          onClick={() => onVoiceAccess(p.peerId, "voice")}
                        >
                          음성+자막
                        </button>
                        <button
                          type="button"
                          className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${
                            p.voiceAccess !== "voice"
                              ? "bg-ink-accent text-white"
                              : "border border-ink-line"
                          }`}
                          onClick={() => onVoiceAccess(p.peerId, "caption")}
                        >
                          자막만
                        </button>
                      </div>
                    ) : null}
                    <label className="flex items-center gap-2 text-xs text-ink-muted">
                      볼륨
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={volumes[p.peerId] ?? 100}
                        onChange={(e) => onVolume(p.peerId, Number(e.target.value))}
                        className="flex-1"
                      />
                      <span className="w-8 text-right">{volumes[p.peerId] ?? 100}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onCall(p.peerId)}
                      className="w-full rounded-xl bg-rose-600/90 px-3 py-2 text-sm font-semibold text-white"
                    >
                      CALL
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
