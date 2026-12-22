"use client";

import {
  ROLE_COLORS,
  ROLE_LABELS,
  type IntercomRole,
  type VoiceClipPlayingBroadcast,
} from "@intercom/types";
import type { CaptionLine } from "@/hooks/useIntercomSession";

/** 전체 화면 스테이지 모니터 — 자막 초대형 (항상 최신) */
export function StageMonitor({
  open,
  onClose,
  captions,
  interimCaption,
  interimRole,
  playing,
}: {
  open: boolean;
  onClose: () => void;
  captions: CaptionLine[];
  interimCaption: string;
  interimRole: IntercomRole;
  playing: VoiceClipPlayingBroadcast | null;
  roomId?: string;
}) {
  if (!open) return null;

  // 오래된 → 최신. 하단 목록은 최근 4줄.
  const finalsOldestFirst = [...captions.filter((c) => !c.interim)].slice(-12);
  const recent = finalsOldestFirst.slice(-4);
  const lastFinal = finalsOldestFirst[finalsOldestFirst.length - 1];
  const remoteInterim = captions.filter((c) => c.interim).at(-1);

  const latest = interimCaption
    ? { nickname: "나", role: interimRole, text: interimCaption, interim: true }
    : remoteInterim
      ? {
          nickname: remoteInterim.nickname,
          role: remoteInterim.role,
          text: remoteInterim.text,
          interim: true,
        }
      : lastFinal
        ? {
            nickname: lastFinal.nickname,
            role: lastFinal.role,
            text: lastFinal.text,
            interim: false,
          }
        : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#050608] text-white">
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-white/50">Stage Monitor</p>
          <p className="text-sm text-white/70">스테이지 모니터</p>
        </div>
        <button
          type="button"
          className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold"
          onClick={onClose}
        >
          모니터 종료
        </button>
      </div>

      {playing ? (
        <div className="shrink-0 px-4 pb-2 text-center text-sm text-emerald-300/90">
          송출 · {playing.nickname} ({ROLE_LABELS[playing.role]})
          {playing.priority ? " · 총괄 우선" : ""}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 pb-10">
        {latest ? (
          <p
            className={`max-w-5xl text-center font-semibold leading-tight ${
              latest.interim ? "italic opacity-90" : ""
            }`}
            style={{
              color: ROLE_COLORS[latest.role] || "#E2E8F0",
              fontSize: "clamp(2rem, 7vw, 4.5rem)",
            }}
          >
            <span className="mb-3 block text-[0.35em] font-bold tracking-wide opacity-70">
              [{ROLE_LABELS[latest.role]}] {latest.nickname}
            </span>
            {latest.text}
          </p>
        ) : (
          <p className="text-2xl text-white/40">자막 대기 중</p>
        )}
      </div>

      <div className="shrink-0 border-t border-white/10 px-4 py-3">
        <ul className="mx-auto flex max-w-5xl flex-col gap-1.5">
          {recent.map((line) => (
            <li
              key={line.id}
              className="truncate text-lg font-medium"
              style={{ color: ROLE_COLORS[line.role] || "#94A3B8" }}
            >
              <span className="opacity-70">[{ROLE_LABELS[line.role]}] </span>
              {line.nickname}: {line.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
