"use client";

/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 입장 UI — 패드·맥·윈도우는 다시 열 때마다 총괄 또는 게스트를 고른다. 폰은 게스트만. 게스트는 비밀번호·QR·문자 링크.
 * 상황실은 ?ops= 관리자 발급 링크만. 방 번호는 화면에 쓰지 않음.
 */
import { useEffect, useMemo, useRef, useState } from "react";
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
import { loadHostInviteSecret } from "@/lib/hostSession";
import { digitsPhone, loginAccount } from "@/lib/loginAccount";
import { parseInvitePayload } from "@/lib/inviteLink";
import { defaultSignalingUrl, opsLinkBySecretUrl } from "@/lib/signalingUrl";

export function JoinForm({
  initialRoom,
  initialOpsToken,
  initialInviteSecret,
  joining,
  error,
  overlapRooms,
  onJoin,
}: {
  initialRoom: string;
  initialOpsToken?: string;
  initialInviteSecret?: string;
  joining: boolean;
  error: string | null;
  overlapRooms?: string[];
  onJoin: (values: JoinFormValues) => void;
}) {
  const opsMode = Boolean(initialOpsToken?.trim());
  const inviteFromLink = Boolean(initialInviteSecret?.trim());
  const [serverUrl, setServerUrl] = useState(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("intercom.signalingURL")?.trim();
      if (saved) return saved.replace(/\/$/, "");
    }
    return defaultSignalingUrl();
  });
  const [nickname, setNickname] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [screen, setScreen] = useState<"host" | "join" | null>(
    opsMode || inviteFromLink ? "join" : null,
  );
  const [canChooseLead, setCanChooseLead] = useState(false);
  const [deviceReady, setDeviceReady] = useState(false);
  const [inviteSecret, setInviteSecret] = useState(initialInviteSecret?.trim() || "");
  const [pickedRoomId, setPickedRoomId] = useState("");
  const [roleOptionId, setRoleOptionId] = useState("crew");
  const [parentPeerId, setParentPeerId] = useState("");
  const [features, setFeatures] = useState<IntercomFeatureFlags>(FEATURE_FLAGS_GENERAL);
  const [featuresNote, setFeaturesNote] = useState<string | null>(null);
  const [opsLinkNote, setOpsLinkNote] = useState<string | null>(null);
  const [opsLinkBusy, setOpsLinkBusy] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [scanning, setScanning] = useState(false);

  const joinOptions = useMemo(
    () => performanceJoinOptions(features).filter((o) => o.role !== "lead"),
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

  const loginReady =
    Boolean(nickname.trim()) &&
    digitsPhone(phone).length >= 10 &&
    digitsPhone(phone).length <= 11 &&
    password.trim().length >= 4;

  const startHost = async () => {
    const url = serverUrl.trim().replace(/\/$/, "");
    if (!url || joining || loginBusy || !loginReady) return;
    setLoginBusy(true);
    try {
      const login = await loginAccount(url, nickname, phone, password);
      onJoin({
        serverUrl: url,
        roomId: "",
        nickname: login.name,
        entryMode: "host",
        inviteSecret: loadHostInviteSecret() || undefined,
        role: "lead",
        channel: "ALL",
        loginToken: login.token,
      });
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "로그인하지 못했습니다");
    } finally {
      setLoginBusy(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = window.navigator.userAgent;
    const phone = /iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua));
    const desktopApp = Boolean(window.intercomDesktop?.isDesktop);
    const allowLead = desktopApp || !phone;
    setCanChooseLead(allowLead);
    setDeviceReady(true);
    if (!allowLead && !opsMode) setScreen("join");
    // 다시 열 때마다 선택을 기억하지 않는다. 자동으로 총괄 시작하지 않는다.
  }, [opsMode]);

  const needsParent =
    screen === "join" &&
    !opsMode &&
    features.roleTree &&
    selectedOption.role === "crew";
  const canSubmitJoin = useMemo(() => {
    if (opsMode) {
      return Boolean(
        serverUrl.trim() &&
          initialRoom.trim() &&
          loginReady &&
          initialOpsToken?.trim(),
      ) && !joining && !loginBusy;
    }
    return (
      Boolean(serverUrl.trim() && loginReady && inviteSecret.trim()) &&
      inviteSecret.trim().length >= 4 &&
      !joining &&
      !loginBusy &&
      (!needsParent || parentPeerId.trim())
    );
  }, [
    opsMode,
    serverUrl,
    initialRoom,
    loginReady,
    inviteSecret,
    joining,
    loginBusy,
    needsParent,
    parentPeerId,
    initialOpsToken,
  ]);

  const issueOpsLink = async () => {
    const url = serverUrl.trim().replace(/\/$/, "");
    if (!url || inviteSecret.trim().length < 4) {
      setOpsLinkNote("초대 비밀번호(4자 이상)가 필요합니다.");
      return;
    }
    setOpsLinkBusy(true);
    setOpsLinkNote(null);
    try {
      const res = await fetch(opsLinkBySecretUrl(url), {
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
        setOpsLinkNote("상황실 링크를 복사했습니다. 감독에게 이 링크만 전달하세요.");
      } catch {
        setOpsLinkNote("상황실 링크를 복사하지 못했습니다.");
      }
    } catch (e) {
      setOpsLinkNote(e instanceof Error ? e.message : "상황실 링크 발급 실패");
    } finally {
      setOpsLinkBusy(false);
    }
  };

  const applyScanned = (raw: string) => {
    const parsed = parseInvitePayload(raw);
    if (parsed.signalingUrl) {
      setServerUrl(parsed.signalingUrl);
      window.localStorage.setItem("intercom.signalingURL", parsed.signalingUrl);
    }
    if (parsed.inviteSecret) {
      setInviteSecret(parsed.inviteSecret);
      setScreen("join");
      setScanNote("QR에서 초대 비밀번호를 읽었습니다.");
      return;
    }
    setScanNote("QR에서 초대 정보를 찾지 못했습니다.");
  };

  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let cancelled = false;
    const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (!Detector) {
          setScanNote("이 브라우저는 QR 인식을 지원하지 않습니다. 카메라 앱으로 찍거나 비밀번호를 입력하세요.");
          return;
        }
        const detector = new Detector({ formats: ["qr_code"] });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const raw = codes[0]?.rawValue;
            if (raw) {
              applyScanned(raw);
              setScanning(false);
              return;
            }
          } catch {
            /* 다음 프레임 */
          }
          timer = window.setTimeout(() => {
            void tick();
          }, 250);
        };
        void tick();
      } catch {
        setScanNote("카메라를 열지 못했습니다. 비밀번호를 입력하세요.");
        setScanning(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [scanning]);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="mb-8">
        <p className="text-sm uppercase tracking-[0.2em] text-ink-muted">Smart Intercom</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink-text">스마트인터컴</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {opsMode
            ? "상황실 링크로 입장합니다. 이름·전화번호·비밀번호로 로그인합니다."
            : screen === "host"
              ? "총괄로 시작합니다. 이름·전화번호·비밀번호로 로그인합니다."
              : screen === "join"
                ? "게스트로 입장합니다. 로그인 뒤 초대 비밀번호·QR·문자 링크를 씁니다."
                : "이름·전화번호·비밀번호로 로그인한 뒤 총괄인지 게스트인지 고릅니다."}
        </p>
        {featuresNote ? (
          <p className="mt-2 text-xs text-ink-muted">{featuresNote}</p>
        ) : null}
        {!serverUrl.trim() ? (
          <p className="mt-2 text-xs text-amber-200/90">
            연결 설정이 없습니다. 페이지를 다시 열어 주세요.
          </p>
        ) : null}
      </div>

      <form
        className="space-y-4 rounded-2xl border border-ink-line bg-ink-panel/90 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.35)]"
        onSubmit={(e) => {
          e.preventDefault();
          const url = serverUrl.trim().replace(/\/$/, "");
          void (async () => {
            if (!loginReady || loginBusy) return;
            setLoginBusy(true);
            try {
              const login = await loginAccount(url, nickname, phone, password);
              if (opsMode) {
                if (!canSubmitJoin) return;
                onJoin({
                  serverUrl: url,
                  roomId: initialRoom.trim().toUpperCase(),
                  nickname: login.name,
                  entryMode: "join",
                  opsToken: initialOpsToken!.trim(),
                  role: "ops",
                  channel: "ALL",
                  loginToken: login.token,
                });
                return;
              }
              if (screen === "host") {
                if (canChooseLead) {
                  onJoin({
                    serverUrl: url,
                    roomId: "",
                    nickname: login.name,
                    entryMode: "host",
                    inviteSecret: loadHostInviteSecret() || undefined,
                    role: "lead",
                    channel: "ALL",
                    loginToken: login.token,
                  });
                }
                return;
              }
              if (screen !== "join") return;
              if (!canSubmitJoin) return;
              onJoin({
                serverUrl: url,
                roomId: pickedRoomId.trim().toUpperCase(),
                nickname: login.name,
                entryMode: "join",
                inviteSecret: inviteSecret.trim(),
                role: selectedOption.role,
                channel: selectedOption.channel || "ALL",
                branchPath: selectedOption.branchPath,
                parentPeerId: parentPeerId.trim() || undefined,
                loginToken: login.token,
              });
            } catch (err) {
              window.alert(err instanceof Error ? err.message : "로그인하지 못했습니다");
            } finally {
              setLoginBusy(false);
            }
          })();
        }}
      >
        {!opsMode && deviceReady && canChooseLead ? (
          <fieldset className="space-y-2">
            <legend className="text-xs text-ink-muted">시작 방식</legend>
            <div className="flex gap-2">
              <button
                type="button"
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm ${
                  screen === "host"
                    ? "border-ink-accent bg-ink-accent/20 text-ink-text"
                    : "border-ink-line bg-ink-bg text-ink-muted"
                }`}
                onClick={() => setScreen("host")}
              >
                총괄
              </button>
              <button
                type="button"
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm ${
                  screen === "join"
                    ? "border-ink-accent bg-ink-accent/20 text-ink-text"
                    : "border-ink-line bg-ink-bg text-ink-muted"
                }`}
                onClick={() => setScreen("join")}
              >
                게스트
              </button>
            </div>
          </fieldset>
        ) : !opsMode && deviceReady ? (
          <p className="text-xs text-ink-muted">폰은 게스트로만 입장합니다.</p>
        ) : !opsMode ? (
          <p className="text-xs text-ink-muted">기기를 확인하는 중…</p>
        ) : (
          <p className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-sm text-violet-100">
            역할: {ROLE_LABELS.ops} (관리자 링크)
          </p>
        )}

        {screen === "join" && !opsMode ? (
          <>
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-muted">초대 비밀번호</span>
              <input
                className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
                type="password"
                value={inviteSecret}
                onChange={(e) => setInviteSecret(e.target.value)}
                placeholder="4자 이상"
                autoComplete="off"
              />
            </label>
            <button
              type="button"
              className="w-full rounded-xl border border-ink-line px-3 py-2 text-sm"
              onClick={() => setScanning((v) => !v)}
            >
              {scanning ? "QR 스캔 중지" : "QR 찍기"}
            </button>
            {scanning ? (
              <video
                ref={videoRef}
                className="h-48 w-full rounded-xl bg-black object-cover"
                muted
                playsInline
              />
            ) : null}
            {scanNote ? <p className="text-xs text-ink-muted">{scanNote}</p> : null}
          </>
        ) : null}

        {screen === "host" && !opsMode ? (
          <p className="rounded-xl border border-ink-line bg-ink-bg/60 px-3 py-2 text-sm text-ink-muted">
            역할: {ROLE_LABELS.lead} (공연 트리 총괄). 시작하면 참가자용 QR과 문자 링크가 나옵니다.
          </p>
        ) : null}

        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">이름</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={opsMode ? "상황실" : "이름"}
            autoComplete="name"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">전화번호</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="숫자 10~11자리"
            inputMode="tel"
            autoComplete="tel"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs text-ink-muted">비밀번호</span>
          <input
            className="w-full rounded-xl border border-ink-line bg-ink-bg px-3 py-2.5 outline-none ring-ink-accent focus:ring-2"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="4자 이상. 처음이면 계정이 만들어집니다"
            autoComplete="current-password"
          />
        </label>

        {screen === "join" && !opsMode ? (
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

        {screen === "join" && !opsMode && features.situationRoom ? (
          <div className="space-y-2 rounded-xl border border-ink-line bg-ink-bg/60 p-3">
            <p className="text-xs text-ink-muted">
              상황실 링크는 초대 비밀번호로 발급합니다. 감독에게 이 링크만 전달하세요.
            </p>
            <button
              type="button"
              disabled={opsLinkBusy || inviteSecret.trim().length < 4}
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

        {error ? (
          <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        ) : null}

        {(overlapRooms || []).length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs text-ink-muted">같은 비밀번호의 방이 여러 개입니다. 들어갈 방을 고르세요.</p>
            <div className="flex flex-wrap gap-2">
              {(overlapRooms || []).map((id) => (
                <button
                  key={id}
                  type="button"
                  className="rounded-xl border border-ink-line px-3 py-2 text-sm"
                  onClick={() => {
                    setPickedRoomId(id);
                    const url = serverUrl.trim().replace(/\/$/, "");
                    void (async () => {
                      try {
                        const login = await loginAccount(url, nickname, phone, password);
                        onJoin({
                          serverUrl: url,
                          roomId: id,
                          nickname: login.name,
                          entryMode: "join",
                          inviteSecret: inviteSecret.trim(),
                          role: selectedOption.role,
                          channel: selectedOption.channel || "ALL",
                          branchPath: selectedOption.branchPath,
                          parentPeerId: parentPeerId.trim() || undefined,
                          loginToken: login.token,
                        });
                      } catch (err) {
                        window.alert(err instanceof Error ? err.message : "로그인하지 못했습니다");
                      }
                    })();
                  }}
                >
                  {id}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={
            joining ||
            loginBusy ||
            !serverUrl.trim() ||
            screen == null ||
            !loginReady ||
            (screen === "join" && !canSubmitJoin) ||
            (opsMode && !canSubmitJoin)
          }
          className="w-full rounded-xl bg-ink-accent px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {joining || loginBusy
            ? opsMode
              ? "상황실 입장 중…"
              : screen === "host"
                ? "총괄 세션 시작 중…"
                : "입장 중…"
            : opsMode
              ? "상황실 입장"
              : screen === "host"
                ? "총괄로 시작"
                : screen === "join"
                  ? "게스트로 입장"
                  : "총괄 또는 게스트를 고르세요"}
        </button>
      </form>
    </div>
  );
}
