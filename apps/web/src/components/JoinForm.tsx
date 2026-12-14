"use client";

import { useMemo, useState } from "react";
import {
  CHANNEL_LABELS,
  ROLE_LABELS,
  defaultChannelForRole,
  type ChannelId,
  type IntercomRole,
} from "@intercom/types";
import type { JoinFormValues } from "@/hooks/useIntercomSession";
import { defaultSignalingUrl } from "@/lib/signalingUrl";

const ROLES = Object.keys(ROLE_LABELS) as IntercomRole[];
const CHANNELS = Object.keys(CHANNEL_LABELS) as ChannelId[];

export function JoinForm({
  initialRoom,
  joining,
  error,
  onJoin,
}: {
  initialRoom: string;
  joining: boolean;
  error: string | null;
  onJoin: (values: JoinFormValues) => void;
}) {
  const [serverUrl, setServerUrl] = useState(defaultSignalingUrl);
  const [roomId, setRoomId] = useState(initialRoom);
  const [nickname, setNickname] = useState("");
  const [role, setRole] = useState<IntercomRole>("video");
  const [channel, setChannel] = useState<ChannelId>(defaultChannelForRole("video"));

  const canSubmit = useMemo(
    () => Boolean(serverUrl.trim() && roomId.trim() && nickname.trim()) && !joining,
    [serverUrl, roomId, nickname, joining],
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="mb-8">
        <p className="text-sm uppercase tracking-[0.2em] text-ink-muted">Smart Intercom</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink-text">스마트인터컴</h1>
        <p className="mt-2 text-sm text-ink-muted">
          방 번호·역할 그룹·채널을 고르고 입장하면 마이크와 소리가 바로 준비됩니다.
        </p>
      </div>

      <form
        className="space-y-4 rounded-2xl border border-ink-line bg-ink-panel/90 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.35)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSubmit) return;
          onJoin({
            serverUrl: serverUrl.trim().replace(/\/$/, ""),
            roomId: roomId.trim().toUpperCase(),
            nickname: nickname.trim(),
            role,
            channel,
          });
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">서버 URL</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://juns-macmini.tail894959.ts.net"
            autoComplete="off"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">방 번호 (roomId)</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 uppercase tracking-widest outline-none ring-ink-accent focus:ring-2"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value.toUpperCase())}
            placeholder="ABCD"
            autoComplete="off"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">닉네임</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="CAM1"
            autoComplete="nickname"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-muted">역할 그룹</span>
            <select
              className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
              value={role}
              onChange={(e) => {
                const next = e.target.value as IntercomRole;
                setRole(next);
                setChannel(defaultChannelForRole(next));
              }}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs text-ink-muted">채널</span>
            <select
              className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
              value={channel}
              onChange={(e) => setChannel(e.target.value as ChannelId)}
            >
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full rounded-xl bg-ink-accent px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {joining ? "입장 중…" : "입장"}
        </button>
      </form>
    </div>
  );
}
