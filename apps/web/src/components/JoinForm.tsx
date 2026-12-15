"use client";

/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 입장 UI — 방 번호·초대 비번 중심. LAN/Funnel 주소는 기본 비노출.
 */
import { useEffect, useMemo, useState } from "react";
import {
  FEATURE_FLAGS_GENERAL,
  ROLE_LABELS,
  defaultChannelForRole,
  joinableRoles,
  type ChannelId,
  type IntercomFeatureFlags,
  type IntercomRole,
} from "@intercom/types";
import type { JoinFormValues } from "@/hooks/useIntercomSession";
import { fetchFeaturesCached } from "@/lib/presetsCache";
import { defaultSignalingUrl, inviteStatusUrl } from "@/lib/signalingUrl";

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
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [roomId, setRoomId] = useState(initialRoom);
  const [nickname, setNickname] = useState("");
  const [entryMode, setEntryMode] = useState<"host" | "join">("join");
  const [inviteSecret, setInviteSecret] = useState("");
  const [role, setRole] = useState<IntercomRole>("crew");
  const [channel, setChannel] = useState<ChannelId>(defaultChannelForRole("crew"));
  const [parentPeerId, setParentPeerId] = useState("");
  const [branchHint, setBranchHint] = useState("");
  const [features, setFeatures] = useState<IntercomFeatureFlags>(FEATURE_FLAGS_GENERAL);
  const [featuresNote, setFeaturesNote] = useState<string | null>(null);
  const [hostedNote, setHostedNote] = useState<string | null>(null);

  const roles = useMemo(() => joinableRoles(features), [features]);

  useEffect(() => {
    if (!roles.includes(role)) {
      const next = roles[0] || "crew";
      setRole(next);
      setChannel(defaultChannelForRole(next));
    }
  }, [roles, role]);

  useEffect(() => {
    let cancelled = false;
    const url = serverUrl.trim().replace(/\/$/, "");
    if (!url) return;
    const timer = setTimeout(() => {
      void (async () => {
        const body = await fetchFeaturesCached(url);
        if (cancelled) return;
        setFeatures(body);
        setFeaturesNote(
          body.tier === "enterprise"
            ? "개별계약 · 역할 트리·상황실 사용 가능"
            : "일반(소규모) · 트리·상황실은 개별계약",
        );
      })();
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [serverUrl]);

  useEffect(() => {
    let cancelled = false;
    const url = serverUrl.trim().replace(/\/$/, "");
    const rid = roomId.trim().toUpperCase();
    if (!url || !rid) {
      setHostedNote(null);
      return;
    }
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(inviteStatusUrl(url, rid), {
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) throw new Error("status");
          const body = (await res.json()) as { hosted?: boolean };
          if (cancelled) return;
          if (body.hosted) {
            setHostedNote("이 방은 이미 열려 있습니다. 「입장」으로 초대 비밀번호를 입력하세요.");
            setEntryMode((m) => (m === "host" ? "join" : m));
          } else {
            setHostedNote("아직 열린 방이 아닙니다. 초대자는 「방 만들기」로 비밀번호를 정하세요.");
          }
        } catch {
          if (!cancelled) setHostedNote(null);
        }
      })();
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [serverUrl, roomId]);

  const needsParent = features.roleTree && (role === "team" || role === "crew");
  const canSubmit = useMemo(
    () =>
      Boolean(serverUrl.trim() && roomId.trim() && nickname.trim() && inviteSecret.trim()) &&
      inviteSecret.trim().length >= 4 &&
      !joining &&
      (!needsParent || parentPeerId.trim()),
    [serverUrl, roomId, nickname, inviteSecret, joining, needsParent, parentPeerId],
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="mb-8">
        <p className="text-sm uppercase tracking-[0.2em] text-ink-muted">Smart Intercom</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink-text">스마트인터컴</h1>
        <p className="mt-2 text-sm text-ink-muted">
          방 번호와 초대 비밀번호만으로 들어갑니다. 서버 주소는 자동으로 맞춥니다.
        </p>
        {featuresNote ? (
          <p className="mt-2 text-xs text-ink-muted">{featuresNote}</p>
        ) : null}
        {hostedNote ? (
          <p className="mt-2 text-xs text-ink-muted">{hostedNote}</p>
        ) : null}
        {!serverUrl.trim() ? (
          <p className="mt-2 text-xs text-amber-200/90">
            서버 주소를 아직 모릅니다. 아래 「고급 설정」에서 시그널링 URL을 넣으세요.
          </p>
        ) : null}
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
            entryMode,
            inviteSecret: inviteSecret.trim(),
            role,
            channel,
            branchPath: branchHint.trim() || undefined,
            parentPeerId: parentPeerId.trim() || undefined,
          });
        }}
      >
        <fieldset className="space-y-2">
          <legend className="text-xs text-ink-muted">입장 방식</legend>
          <div className="flex gap-2">
            <button
              type="button"
              className={`flex-1 rounded-xl border px-3 py-2.5 text-sm ${
                entryMode === "host"
                  ? "border-ink-accent bg-ink-accent/20 text-ink-text"
                  : "border-ink-line bg-ink-bg text-ink-muted"
              }`}
              onClick={() => setEntryMode("host")}
            >
              방 만들기 (초대자)
            </button>
            <button
              type="button"
              className={`flex-1 rounded-xl border px-3 py-2.5 text-sm ${
                entryMode === "join"
                  ? "border-ink-accent bg-ink-accent/20 text-ink-text"
                  : "border-ink-line bg-ink-bg text-ink-muted"
              }`}
              onClick={() => setEntryMode("join")}
            >
              입장
            </button>
          </div>
        </fieldset>

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">방 번호</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 uppercase tracking-widest outline-none ring-ink-accent focus:ring-2"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value.toUpperCase())}
            placeholder="ABCD"
            autoComplete="off"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">
            {entryMode === "host"
              ? "초대 비밀번호 (이 방에서 쓸 비밀번호를 정하세요)"
              : "초대 비밀번호 (초대자에게 받은 비밀번호)"}
          </span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            type="password"
            value={inviteSecret}
            onChange={(e) => setInviteSecret(e.target.value)}
            placeholder="4자 이상"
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

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">역할</span>
          <select
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            value={role}
            onChange={(e) => {
              const next = e.target.value as IntercomRole;
              setRole(next);
              setChannel(defaultChannelForRole(next));
            }}
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>

        {features.roleTree && (role === "mid" || role === "team" || role === "crew") ? (
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-muted">
              가지 힌트 (선택 · 예 mid=1, team=1.07, crew=1.07.03)
            </span>
            <input
              className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
              value={branchHint}
              onChange={(e) => setBranchHint(e.target.value)}
              placeholder="비우면 서버가 빈 슬롯 배정"
              autoComplete="off"
            />
          </label>
        ) : null}

        {needsParent ? (
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-muted">
              상위 peerId ({role === "team" ? "중간" : "팀장"})
            </span>
            <input
              className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
              value={parentPeerId}
              onChange={(e) => setParentPeerId(e.target.value)}
              placeholder="부모 참가자 peerId"
              autoComplete="off"
            />
          </label>
        ) : null}

        <div className="border-t border-ink-line pt-3">
          <button
            type="button"
            className="text-xs text-ink-muted underline-offset-2 hover:text-ink-text hover:underline"
            onClick={() => setShowAdvanced((v) => !v)}
          >
            {showAdvanced ? "고급 설정 숨기기" : "고급 설정 (서버 URL)"}
          </button>
          {showAdvanced ? (
            <label className="mt-3 block space-y-1.5">
              <span className="text-xs text-ink-muted">
                시그널링 URL (보통 비움 · 빌드 env·자동 감지 사용)
              </span>
              <input
                className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="비우면 자동"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          ) : null}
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
          {joining
            ? entryMode === "host"
              ? "방 여는 중…"
              : "입장 중…"
            : entryMode === "host"
              ? "방 만들기"
              : "입장"}
        </button>
      </form>
    </div>
  );
}
