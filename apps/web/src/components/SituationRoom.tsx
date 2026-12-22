"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ROLE_COLORS,
  ROLE_LABELS,
  ROLE_ORDER,
  type IntercomRole,
  type VoiceClipPlayingBroadcast,
} from "@intercom/types";
import type { CaptionLine } from "@/hooks/useIntercomSession";

type BranchFilter = "all" | string;

/**
 * 상황실 전용 전 대화 자막 미러 모니터.
 * enterprise + situationRoom 일 때 ops 역할이 사용.
 * 외부(GPS Tracker 등) 미러는 서버 CaptionMirrorPublisher 계약.
 */
export function SituationRoom({
  open,
  onClose,
  captions,
  interimCaption,
  interimRole,
  interimBranch,
  playing,
}: {
  open: boolean;
  onClose: () => void;
  captions: CaptionLine[];
  interimCaption: string;
  interimRole: IntercomRole;
  interimBranch?: string;
  playing: VoiceClipPlayingBroadcast | null;
  roomId?: string;
}) {
  const [roleFilter, setRoleFilter] = useState<IntercomRole | "all">("all");
  const [branchFilter, setBranchFilter] = useState<BranchFilter>("all");
  const listRef = useRef<HTMLUListElement>(null);

  // 오래된 → 최신
  const finals = useMemo(() => {
    return [...captions.filter((c) => !c.interim)]
      .filter((c) => (roleFilter === "all" ? true : c.role === roleFilter))
      .filter((c) => {
        if (branchFilter === "all") return true;
        const bp = c.branchPath || "";
        return bp === branchFilter || bp.startsWith(`${branchFilter}.`);
      })
      .slice(-40);
  }, [captions, roleFilter, branchFilter]);

  const recent = finals.slice(-12);
  const lastFinal = finals[finals.length - 1];

  const branches = useMemo(() => {
    const set = new Set<string>();
    for (const c of captions) {
      const bp = c.branchPath || "";
      if (!bp) continue;
      set.add(bp.split(".")[0]!);
    }
    return [...set].sort();
  }, [captions]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [recent[recent.length - 1]?.id, interimCaption]);

  if (!open) return null;

  const latest = interimCaption
    ? {
        nickname: "나",
        role: interimRole,
        text: interimCaption,
        interim: true,
        branchPath: interimBranch || "",
      }
    : lastFinal
      ? {
          nickname: lastFinal.nickname,
          role: lastFinal.role,
          text: lastFinal.text,
          interim: false,
          branchPath: lastFinal.branchPath || "",
        }
      : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#050608] text-white">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-violet-300/80">상황실 · Situation</p>
          <p className="text-sm text-white/70">전 가지 자막 미러</p>
        </div>
        <button
          type="button"
          className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold"
          onClick={onClose}
        >
          닫기
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap gap-1 px-4 pb-2">
        <FilterChip
          active={roleFilter === "all"}
          label="역할 전체"
          onClick={() => setRoleFilter("all")}
        />
        {ROLE_ORDER.filter((r) => r !== "guest").map((r) => (
          <FilterChip
            key={r}
            active={roleFilter === r}
            label={ROLE_LABELS[r]}
            color={ROLE_COLORS[r]}
            onClick={() => setRoleFilter(r)}
          />
        ))}
        <span className="mx-1 self-center text-white/30">|</span>
        <FilterChip
          active={branchFilter === "all"}
          label="가지 전체"
          onClick={() => setBranchFilter("all")}
        />
        {branches.map((b) => (
          <FilterChip
            key={b}
            active={branchFilter === b}
            label={`가지 ${b}`}
            onClick={() => setBranchFilter(b)}
          />
        ))}
      </div>

      {playing ? (
        <div className="shrink-0 px-4 pb-2 text-center text-sm text-emerald-300/90">
          송출 · {playing.nickname} ({ROLE_LABELS[playing.role]})
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 pb-6">
        {latest ? (
          <p
            className={`max-w-5xl text-center font-semibold leading-tight ${
              latest.interim ? "italic opacity-90" : ""
            }`}
            style={{
              color: ROLE_COLORS[latest.role] || "#E2E8F0",
              fontSize: "clamp(1.75rem, 6vw, 3.75rem)",
            }}
          >
            <span className="mb-3 block text-[0.35em] font-bold tracking-wide opacity-70">
              [{ROLE_LABELS[latest.role]}] {latest.nickname}
              {latest.branchPath ? ` · ${latest.branchPath}` : ""}
            </span>
            {latest.text}
          </p>
        ) : (
          <p className="text-2xl text-white/40">전 가지 자막 대기 중</p>
        )}
      </div>

      <div className="min-h-0 max-h-[28vh] shrink-0 overflow-y-auto border-t border-white/10 px-4 py-3">
        <ul ref={listRef} className="mx-auto flex max-w-5xl flex-col gap-1.5">
          {recent.map((line) => (
            <li
              key={line.id}
              className="truncate text-base font-medium"
              style={{ color: ROLE_COLORS[line.role] || "#94A3B8" }}
            >
              <span className="opacity-70">
                [{ROLE_LABELS[line.role]}
                {line.branchPath ? `/${line.branchPath}` : ""}]{" "}
              </span>
              {line.nickname}: {line.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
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
  color?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
        active ? "bg-white text-black" : "bg-white/10 text-white/80"
      }`}
      style={active && color ? { backgroundColor: color, color: "#0B0D10" } : undefined}
    >
      {label}
    </button>
  );
}
