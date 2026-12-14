"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function QrInviteModal({
  open,
  roomId,
  onClose,
}: {
  open: boolean;
  roomId: string;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const inviteUrl =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;

  useEffect(() => {
    if (!open || !inviteUrl) return;
    let cancelled = false;
    void QRCode.toDataURL(inviteUrl, {
      width: 280,
      margin: 2,
      color: { dark: "#0D0F12", light: "#FFFFFF" },
    }).then((url) => {
      if (!cancelled) setDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [open, inviteUrl]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-ink-line bg-ink-panel p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold">QR 초대</h2>
        <p className="mt-1 text-sm text-ink-muted">스캔하면 방 번호가 자동 입력됩니다.</p>
        <div className="mt-4 flex justify-center rounded-xl bg-white p-3">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dataUrl} alt={`방 ${roomId} 초대 QR`} className="h-56 w-56" />
          ) : (
            <div className="flex h-56 w-56 items-center justify-center text-sm text-ink-muted">생성 중…</div>
          )}
        </div>
        <p className="mt-3 break-all text-xs text-ink-muted">{inviteUrl}</p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="flex-1 rounded-xl bg-ink-accent px-3 py-2 text-sm font-semibold text-white"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(inviteUrl);
              } catch {
                /* ignore */
              }
            }}
          >
            링크 복사
          </button>
          <button
            type="button"
            className="rounded-xl border border-ink-line px-3 py-2 text-sm"
            onClick={onClose}
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
