"use client";

/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * QR 초대 — 숨겨진 접속 주소와 비밀번호. 주소는 화면에 쓰지 않음.
 */
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { buildInviteUrl, inviteShareOrigin, shareInviteLink } from "@/lib/inviteLink";

export function QrInviteModal({
  open,
  inviteSecret,
  serverUrl,
  onClose,
}: {
  open: boolean;
  inviteSecret: string;
  serverUrl: string;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [shareNote, setShareNote] = useState<string | null>(null);
  const inviteUrl =
    inviteSecret.trim().length >= 4
      ? buildInviteUrl(inviteShareOrigin(serverUrl), inviteSecret)
      : "";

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

  useEffect(() => {
    if (!open) setShareNote(null);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-ink-line bg-ink-panel p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold">QR 초대</h2>
        <p className="mt-1 text-sm text-ink-muted">
          스캔하면 바로 입장 준비가 됩니다. QR을 못 쓰면 아래 비밀번호만 알려 주세요.
        </p>
        {inviteSecret ? (
          <p className="mt-3 text-center font-mono text-2xl tracking-[0.2em] text-ink-text">
            {inviteSecret}
          </p>
        ) : (
          <p className="mt-3 text-center text-sm text-ink-muted">초대 비밀번호를 아직 모릅니다.</p>
        )}
        <div className="mt-4 flex justify-center rounded-xl bg-white p-3">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dataUrl} alt="초대 QR" className="h-56 w-56" />
          ) : (
            <div className="flex h-56 w-56 items-center justify-center text-sm text-ink-muted">생성 중…</div>
          )}
        </div>
        {shareNote ? (
          <p className="mt-3 text-xs text-ink-muted">{shareNote}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="flex-1 rounded-xl bg-ink-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            disabled={!inviteUrl}
            onClick={() => {
              void shareInviteLink(inviteUrl).then((note) => {
                if (note) setShareNote(note);
              });
            }}
          >
            문자로 보내기
          </button>
          <button
            type="button"
            className="rounded-xl border border-ink-line px-3 py-2 text-sm disabled:opacity-50"
            disabled={!inviteSecret}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(inviteSecret);
                setShareNote("비밀번호를 복사했습니다.");
              } catch {
                setShareNote("비밀번호를 복사하지 못했습니다.");
              }
            }}
          >
            비밀번호 복사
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
