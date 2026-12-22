"use client";

import { useEffect, useRef } from "react";
import {
  ROLE_COLORS,
  ROLE_LABELS,
  type CaptionSize,
  type IntercomRole,
} from "@intercom/types";
import type { CaptionLine } from "@/hooks/useIntercomSession";

/** 기본(lg)=기존 최대. 그룹 자막은 한 단계 더 큼 */
const BASE_PX: Record<CaptionSize, number> = {
  sm: 14,
  md: 16,
  lg: 18,
};

export function CaptionBar({
  captions,
  interimCaption,
  interimRole,
  captionSize,
  onCaptionSize,
  speechSupported,
  textValue,
  onTextValue,
  onSendText,
  showSizeControls = false,
  fillHeight = false,
}: {
  captions: CaptionLine[];
  interimCaption: string;
  interimRole: IntercomRole;
  captionSize: CaptionSize;
  onCaptionSize: (size: CaptionSize) => void;
  speechSupported: boolean;
  textValue: string;
  onTextValue: (v: string) => void;
  onSendText: () => void;
  showSizeControls?: boolean;
  /** 폰 기본 화면에서 자막이 절반 비중을 차지 */
  fillHeight?: boolean;
}) {
  // 위=오래된 것, 아래=최신
  const finalsOldestFirst = [...captions.filter((c) => !c.interim)].slice(-30);
  const remoteInterim = captions.filter((c) => c.interim);
  const listRef = useRef<HTMLDivElement>(null);
  const basePx = BASE_PX[captionSize];
  const groupPx = Math.round(basePx * 1.35);
  const bottomId =
    interimCaption ||
    remoteInterim.at(-1)?.id ||
    finalsOldestFirst.at(-1)?.id ||
    "";

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [bottomId]);

  return (
    <section
      className={`flex min-h-0 flex-col rounded-2xl border border-ink-line bg-ink-panel/80 p-3 ${
        fillHeight ? "flex-1" : ""
      }`}
    >
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <h2 className="text-sm font-medium">자막</h2>
        {showSizeControls ? (
          <div className="flex items-center gap-1 text-xs">
            {(["sm", "md", "lg"] as CaptionSize[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onCaptionSize(size)}
                className={`rounded-lg px-2 py-1 ${
                  captionSize === size ? "bg-ink-accent text-white" : "bg-ink-bg text-ink-muted"
                }`}
              >
                {size === "sm" ? "작게" : size === "md" ? "보통" : "크게"}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div
        ref={listRef}
        className={`min-h-0 flex-1 space-y-2 overflow-y-auto ${fillHeight ? "" : "max-h-52"}`}
        style={fillHeight ? { minHeight: "42dvh" } : undefined}
      >
        {finalsOldestFirst.length === 0 && !interimCaption && remoteInterim.length === 0 ? (
          <p className="text-ink-muted" style={{ fontSize: basePx }}>
            아직 자막이 없습니다.
          </p>
        ) : null}
        {finalsOldestFirst.map((line) => (
          <CaptionRow
            key={line.id}
            nickname={line.nickname}
            role={line.role}
            text={line.text}
            basePx={basePx}
            groupPx={groupPx}
          />
        ))}
        {remoteInterim.map((line) => (
          <CaptionRow
            key={line.id}
            nickname={line.nickname}
            role={line.role}
            text={line.text}
            basePx={basePx}
            groupPx={groupPx}
            interim
          />
        ))}
        {interimCaption ? (
          <CaptionRow
            nickname="나"
            role={interimRole}
            text={interimCaption}
            basePx={basePx}
            groupPx={groupPx}
            interim
          />
        ) : null}
      </div>

      <div className="mt-3 flex shrink-0 gap-2">
        <input
          className="min-w-0 flex-1 rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm outline-none ring-ink-accent focus:ring-2"
          placeholder={speechSupported ? "메시지 입력" : "텍스트 자막 입력"}
          value={textValue}
          onChange={(e) => onTextValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSendText();
            }
          }}
        />
        <button
          type="button"
          className="rounded-xl bg-ink-line px-3 py-2 text-sm"
          onClick={onSendText}
        >
          전송
        </button>
      </div>
    </section>
  );
}

function CaptionRow({
  nickname,
  role,
  text,
  basePx,
  groupPx,
  interim,
}: {
  nickname: string;
  role: IntercomRole;
  text: string;
  basePx: number;
  groupPx: number;
  interim?: boolean;
}) {
  const color = ROLE_COLORS[role] || "#94A3B8";
  return (
    <p
      className={`leading-snug font-semibold ${interim ? "italic opacity-90" : ""}`}
      style={{ color, fontSize: groupPx }}
    >
      <span className="mr-1 font-bold opacity-80" style={{ fontSize: basePx * 0.75 }}>
        [{ROLE_LABELS[role]}]
      </span>
      <span className="opacity-80" style={{ fontSize: basePx }}>
        {nickname}:{" "}
      </span>
      {text}
    </p>
  );
}
