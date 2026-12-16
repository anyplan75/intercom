"use client";

/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 입장 UI — 공연용 역할(총괄·부서감독·팀원). 게스트 없음.
 * 상황실은 ?ops= 관리자 발급 링크만.
 */
import { useEffect, useMemo, useState } from "react";
import {
  FEATURE_FLAGS_GENERAL,
  PERFORMANCE_DEPT_BY_SLOT,
  ROLE_LABELS,
  performanceJoinOptions,
  type ChannelId,
  type IntercomFeatureFlags,
  type IntercomRole,
  type JoinRoleOption,
} from "@intercom/types";
import type { JoinFormValues } from "@/hooks/useIntercomSession";
import { fetchFeaturesCached } from "@/lib/presetsCache";
import { defaultSignalingUrl, inviteStatusUrl, opsLinkUrl } from "@/lib/signalingUrl";

export function JoinForm({
  initialRoom,
  initialOpsToken,
  joining,
  error,
  onJoin,
}: {
  initialRoom: string;
  /** 관리자가 발급한 상황실 링크 토큰 (?ops=) */
  initialOpsToken?: string;
  joining: boolean;
  error: string | null;
  onJoin: (values: JoinFormValues) => void;
}) {
  const opsMode = Boolean(initialOpsToken?.trim());
  const [serverUrl, setServerUrl] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("intercom.signalingURL")?.trim();
      if (saved) return saved.replace(/\/$/, "");
    }
    return defaultSignalingUrl();
  });
  const [showAdvanced, setShowAdvanced] = useState(
    () => !(typeof window !== "undefined"
      ? (window.localStorage.getItem("intercom.signalingURL")?.trim() || defaultSignalingUrl())
      : defaultSignalingUrl()).trim(),
  );
  const [roomId, setRoomId] = useState(initialRoom);
  const [nickname, setNickname] = useState("");
  const [entryMode, setEntryMode] = useState<"host" | "join">(opsMode ? "join" : "join");
  const [inviteSecret, setInviteSecret] = useState("");
  const [roleOptionId, setRoleOptionId] = useState("crew");
  const [parentPeerId, setParentPeerId] = useState("");
  const [features, setFeatures] = useState<IntercomFeatureFlags>(FEATURE_FLAGS_GENERAL);
  const [featuresNote, setFeaturesNote] = useState<string | null>(null);
  const [hostedNote, setHostedNote] = useState<string | null>(null);
  const [opsLinkNote, setOpsLinkNote] = useState<string | null>(null);
  const [opsLinkBusy, setOpsLinkBusy] = useState(false);

  const joinOptions = useMemo(
    () => performanceJoinOptions(features),
    [features],
  );

  const selectedOption: JoinRoleOption = useMemo(() => {
    return (
      joinOptions.find((o) => o.id === roleOptionId) ||
      joinOptions[joinOptions.length - 1] || {
        id: "crew",
        label: ROLE_LABELS.crew,
        role: "crew" as IntercomRole,
        channel: "ALL" as ChannelId,
      }
    );
  }, [joinOptions, roleOptionId]);

  useEffect(() => {
    if (!joinOptions.some((o) => o.id === roleOptionId)) {
      setRoleOptionId(joinOptions[0]?.id || "crew");
    }
  }, [joinOptions, roleOptionId]);

  useEffect(() => {
    let cancelled = false;
    const url = serverUrl.trim().replace(/\/$/, "");
    if (!url) return;
    const timer = setTimeout(() => {
      void (async () => {
        const body = await fetchFeaturesCached(url);
        if (cancelled) return;
        setFeatures(body);
        const profileLabel =
          body.profile === "event" ? "행사용(골격)" : "공연용";
        setFeaturesNote(
          body.tier === "enterprise"
            ? `${profileLabel} · 개별계약 · 역할 트리·상황실(링크)`
            : `${profileLabel} · 일반(소규모) · 트리·상황실은 개별계약`,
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
    if (!url || !rid || opsMode) {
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
  }, [serverUrl, roomId, opsMode]);

  const needsParent =
    !opsMode &&
    features.roleTree &&
    selectedOption.role === "crew";
  const canSubmit = useMemo(() => {
    if (opsMode) {
      return Boolean(
        serverUrl.trim() && roomId.trim() && nickname.trim() && initialOpsToken?.trim(),
      ) && !joining;
    }
    return (
      Boolean(serverUrl.trim() && roomId.trim() && nickname.trim() && inviteSecret.trim()) &&
      inviteSecret.trim().length >= 4 &&
      !joining &&
      (!needsParent || parentPeerId.trim())
    );
  }, [
    opsMode,
    serverUrl,
    roomId,
    nickname,
    inviteSecret,
    joining,
    needsParent,
    parentPeerId,
    initialOpsToken,
  ]);

  const issueOpsLink = async () => {
    const url = serverUrl.trim().replace(/\/$/, "");
    const rid = roomId.trim().toUpperCase();
    if (!url || !rid || inviteSecret.trim().length < 4) {
      setOpsLinkNote("방 번호와 초대 비밀번호(4자 이상)가 필요합니다.");
      return;
    }
    setOpsLinkBusy(true);
    setOpsLinkNote(null);
    try {
      const res = await fetch(opsLinkUrl(url, rid), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteSecret: inviteSecret.trim() }),
        signal: AbortSignal.timeout(10000),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        query?: string;
        message?: string;
      };
      if (!res.ok || !body.query) {
        throw new Error(body.message || "상황실 링크를 만들지 못했습니다");
      }
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const full = `${origin}/?${body.query}`;
      try {
        await navigator.clipboard.writeText(full);
        setOpsLinkNote(`상황실 링크를 복사했습니다.\n${full}`);
      } catch {
        setOpsLinkNote(`상황실 링크:\n${full}`);
      }
    } catch (e) {
      setOpsLinkNote(e instanceof Error ? e.message : "상황실 링크 발급 실패");
    } finally {
      setOpsLinkBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="mb-8">
        <p className="text-sm uppercase tracking-[0.2em] text-ink-muted">Smart Intercom</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink-text">스마트인터컴</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {opsMode
            ? "상황실 링크로 입장합니다. 닉네임만 입력하면 됩니다."
            : "방 번호와 초대 비밀번호만으로 들어갑니다. 서버 주소는 자동으로 맞춥니다."}
        </p>
        {featuresNote ? (
          <p className="mt-2 text-xs text-ink-muted">{featuresNote}</p>
        ) : null}
        {hostedNote && !opsMode ? (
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
          if (opsMode) {
            onJoin({
              serverUrl: serverUrl.trim().replace(/\/$/, ""),
              roomId: roomId.trim().toUpperCase(),
              nickname: nickname.trim(),
              entryMode: "join",
              opsToken: initialOpsToken!.trim(),
              role: "ops",
              channel: "ALL",
            });
            return;
          }
          onJoin({
            serverUrl: serverUrl.trim().replace(/\/$/, ""),
            roomId: roomId.trim().toUpperCase(),
            nickname: nickname.trim(),
            entryMode,
            inviteSecret: inviteSecret.trim(),
            role: selectedOption.role,
            channel: selectedOption.channel || "ALL",
            branchPath: selectedOption.branchPath,
            parentPeerId: parentPeerId.trim() || undefined,
          });
        }}
      >
        {!opsMode ? (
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
        ) : (
          <p className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-sm text-violet-100">
            역할: {ROLE_LABELS.ops} (관리자 링크)
          </p>
        )}

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">방 번호</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 uppercase tracking-widest outline-none ring-ink-accent focus:ring-2"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value.toUpperCase())}
            placeholder="ABCD"
            autoComplete="off"
            readOnly={opsMode}
          />
        </label>

        {!opsMode ? (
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
        ) : null}

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">닉네임</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={opsMode ? "상황실" : "CAM1"}
            autoComplete="nickname"
          />
        </label>

        {!opsMode ? (
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-muted">역할 (공연용)</span>
            <select
              className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
              value={roleOptionId}
              onChange={(e) => setRoleOptionId(e.target.value)}
            >
              {joinOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
            {features.roleTree && selectedOption.role === "mid" ? (
              <span className="text-[11px] text-ink-muted">
                {PERFORMANCE_DEPT_BY_SLOT[
                  Number(selectedOption.branchPath) as 1 | 2 | 3 | 4
                ]?.channel || ""}{" "}
                채널 · 슬롯 {selectedOption.branchPath}
              </span>
            ) : null}
          </label>
        ) : null}

        {needsParent ? (
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-muted">소속 감독 peerId</span>
            <input
              className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
              value={parentPeerId}
              onChange={(e) => setParentPeerId(e.target.value)}
              placeholder="음향·영상·조명·무대 감독의 peerId"
              autoComplete="off"
            />
          </label>
        ) : null}

        {!opsMode && features.situationRoom ? (
          <div className="space-y-2 rounded-xl border border-ink-line bg-ink-bg/60 p-3">
            <p className="text-xs text-ink-muted">
              상황실 링크는 관리자(초대 비밀번호)만 발급합니다. 감독에게 이 링크만 전달하세요.
            </p>
            <button
              type="button"
              disabled={opsLinkBusy || inviteSecret.trim().length < 4 || !roomId.trim()}
              onClick={() => void issueOpsLink()}
              className="w-full rounded-xl border border-violet-400/40 px-3 py-2 text-sm text-violet-100 disabled:opacity-50"
            >
              {opsLinkBusy ? "발급 중…" : "상황실 링크 만들기·복사"}
            </button>
            {opsLinkNote ? (
              <p className="whitespace-pre-wrap break-all text-[11px] text-ink-muted">
                {opsLinkNote}
              </p>
            ) : null}
          </div>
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
                onChange={(e) => {
                  const next = e.target.value;
                  setServerUrl(next);
                  const trimmed = next.trim().replace(/\/$/, "");
                  if (trimmed) {
                    window.localStorage.setItem("intercom.signalingURL", trimmed);
                  } else {
                    window.localStorage.removeItem("intercom.signalingURL");
                  }
                }}
                placeholder="https://… (Funnel 또는 LAN)"
                autoComplete="url"
                inputMode="url"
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
            ? opsMode
              ? "상황실 입장 중…"
              : entryMode === "host"
                ? "방 여는 중…"
                : "입장 중…"
            : opsMode
              ? "상황실 입장"
              : entryMode === "host"
                ? "방 만들기"
                : "입장"}
        </button>
      </form>
    </div>
  );
}
