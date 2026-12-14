"use client";

import { useEffect, useRef } from "react";
import type { CaptionSize } from "@intercom/types";
import type { CaptionLine } from "@/hooks/useIntercomSession";

const SIZE_CLASS: Record<CaptionSize, string> = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-base",
};

export function CaptionBar({
  captions,
  interimCaption,
  captionSize,
  onCaptionSize,
  speechSupported,
  textValue,
  onTextValue,
  onSendText,
}: {
  captions: CaptionLine[];
  interimCaption: string;
  captionSize: CaptionSize;
  onCaptionSize: (size: CaptionSize) => void;
  speechSupported: boolean;
  textValue: string;
  onTextValue: (v: string) => void;
  onSendText: () => void;
}) {
  // 최신이 위: 확정 자막은 최근 30개를 뒤집어 표시
  const finalsNewestFirst = [...captions.filter((c) => !c.interim)].slice(-30).reverse();
  const remoteInterim = captions.filter((c) => c.interim);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = 0;
  }, [finalsNewestFirst[0]?.id, interimCaption, remoteInterim[0]?.id]);

  return (
    <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">자막</h2>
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
      </div>

      <div
        ref={listRef}
        className={`max-h-40 space-y-1 overflow-y-auto ${SIZE_CLASS[captionSize]}`}
      >
        {finalsNewestFirst.length === 0 && !interimCaption && remoteInterim.length === 0 ? (
          <p className="text-ink-muted">아직 자막이 없습니다.</p>
        ) : null}
        {interimCaption ? (
          <p className="leading-snug text-sky-300/90 italic">나: {interimCaption}</p>
        ) : null}
        {remoteInterim.map((line) => (
          <p key={line.id} className="leading-snug text-ink-muted italic">
            <span>{line.nickname}: </span>
            {line.text}
          </p>
        ))}
        {finalsNewestFirst.map((line) => (
          <p key={line.id} className="leading-snug">
            <span className="text-ink-muted">{line.nickname}: </span>
            {line.text}
          </p>
        ))}
      </div>

      {!speechSupported ? (
        <div className="mt-3 flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-xl border border-ink-line bg-ink-bg px-3 py-2 text-sm outline-none ring-ink-accent focus:ring-2"
            placeholder="음성 인식 미지원 — 텍스트 자막 입력"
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
      ) : (
        <p className="mt-2 text-[11px] text-ink-muted">
          PTT·핸즈프리 송신 중에만 음성 자막(ko-KR). 루프백으로 타인 말이 내 자막이 되지 않게 막음
        </p>
      )}
    </section>
  );
}
