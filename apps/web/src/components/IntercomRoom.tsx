"use client";

import { useEffect, useState } from "react";
import {
  ROLE_LABELS,
  canControlAllCall,
  canControlTally,
  canEnqueueVoice,
  canSetCrossAllow,
  canSetTransmitTarget,
  canSetVoiceAccess,
  isOpsRole,
} from "@intercom/types";
import type { UseIntercomSessionResult } from "@/hooks/useIntercomSession";
import { AllCallBanner } from "./AllCallBanner";
import { CaptionBar } from "./CaptionBar";
import { ChannelTabs } from "./ChannelTabs";
import { ConnectionBadgeView } from "./ConnectionBadgeView";
import { GroupMonitor } from "./GroupMonitor";
import { LevelMeterView } from "./LevelMeterView";
import { MacroBar } from "./MacroBar";
import { ParticipantDrawer } from "./ParticipantDrawer";
import { QrInviteModal } from "./QrInviteModal";
import { SituationRoom } from "./SituationRoom";
import { StageMonitor } from "./StageMonitor";
import { TallyPanel } from "./TallyPanel";
import { TeamRosterPanel } from "./TeamRosterPanel";
import { TransmitTargetBar } from "./TransmitTargetBar";
import { VoiceQueueBar } from "./VoiceQueueBar";

function selfTallyClass(tally: string): string {
  if (tally === "preview") return "tally-preview";
  if (tally === "program") return "tally-program";
  return "";
}

export function IntercomRoom({ session }: { session: UseIntercomSessionResult }) {
  const {
    self,
    room,
    badges,
    overallBadge,
    captions,
    interimCaption,
    speechSupported,
    captionSize,
    setCaptionSize,
    pttHeld,
    handsFree,
    muted,
    listenMuted,
    level,
    volumes,
    callFlashPeerId,
    leave,
    setChannel,
    setTally,
    startAllCall,
    stopAllCall,
    setHandsFree,
    setMuted,
    setListenMuted,
    setPttHeld,
    setVolume,
    callPeer,
    sendMacro,
    macros,
    sendTextCaption,
    setTransmitTarget,
    setTransmitScope,
    setCrossAllow,
    roleTreeEnabled,
    setVoiceAccess,
    voiceQueue,
    myQueuePosition,
    cancelVoiceClip,
    playingClipMeta,
    audioRefsBind,
    inviteSecret,
    isHostSession,
    loginToken,
    joinToken,
    serverUrl,
  } = session;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [monitorOpen, setMonitorOpen] = useState(false);
  const [situationOpen, setSituationOpen] = useState(false);
  const [canManageRoster, setCanManageRoster] = useState(() => {
    if (typeof window === "undefined") return false;
    const ua = window.navigator.userAgent;
    const phone = /iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua));
    return Boolean(window.intercomDesktop?.isDesktop) || !phone;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = window.navigator.userAgent;
    const phone = /iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua));
    setCanManageRoster(Boolean(window.intercomDesktop?.isDesktop) || !phone);
  }, []);
  const [textCaption, setTextCaption] = useState("");

  const isOps = Boolean(self && isOpsRole(self.role));

  useEffect(() => {
    if (isOps) setSituationOpen(true);
  }, [isOps]);

  useEffect(() => {
    if (isHostSession && inviteSecret) setQrOpen(true);
  }, [isHostSession, inviteSecret]);

  if (!self || !room) return null;

  const canTally = canControlTally(self.role);
  const canAllCall = canControlAllCall(self.role);
  const canTransmitTarget =
    canSetTransmitTarget(self.role) || (roleTreeEnabled && canSetCrossAllow(self.role));
  const canVoiceAccess = canSetVoiceAccess(self.role);
  const canSpeak = canEnqueueVoice(self);

  return (
    <div
      className={`mx-auto flex h-dvh max-h-dvh w-full max-w-3xl flex-col gap-2 overflow-hidden px-3 py-3 ${selfTallyClass(self.tally)}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-ink-line bg-ink-panel/90 px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {self.nickname} · {ROLE_LABELS[self.role]}
            {self.branchPath ? ` · ${self.branchPath}` : ""}
            {self.role === "ops"
              ? self.voiceAccess === "voice"
                ? " · 음성+자막"
                : " · 자막만"
              : ""}
          </p>
          <p className="text-[11px] text-ink-muted">
            {isHostSession ? "총괄 세션" : "연결됨"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <ConnectionBadgeView badge={overallBadge} />
          {isOps ? (
            <button
              type="button"
              className="rounded-xl border border-violet-400/50 px-3 py-1.5 text-sm font-semibold text-violet-200"
              onClick={() => setSituationOpen(true)}
            >
              상황실
            </button>
          ) : (
            <button
              type="button"
              className="rounded-xl border border-ink-line px-3 py-1.5 text-sm font-semibold"
              onClick={() => setMonitorOpen(true)}
            >
              모니터
            </button>
          )}
          <button
            type="button"
            className={`rounded-xl px-3 py-1.5 text-sm ${
              moreOpen ? "bg-ink-accent text-white" : "border border-ink-line"
            }`}
            onClick={() => setMoreOpen((v) => !v)}
          >
            {moreOpen ? "닫기" : "설정"}
          </button>
          <button
            type="button"
            className="rounded-xl bg-ink-line px-3 py-1.5 text-sm"
            onClick={leave}
          >
            나가기
          </button>
        </div>
      </header>

      {room.allCallActive ? (
        <div className="shrink-0">
          <AllCallBanner
            active
            canControl={canAllCall}
            onStart={startAllCall}
            onStop={stopAllCall}
          />
        </div>
      ) : null}

      <div className="shrink-0">
        <ChannelTabs active={self.channel} onChange={setChannel} />
      </div>

      {canTransmitTarget ? (
        <div className="shrink-0">
          <TransmitTargetBar
            self={self}
            participants={room.participants}
            roleTree={roleTreeEnabled}
            onLegacyChange={setTransmitTarget}
            onScopeChange={setTransmitScope}
            onCrossAllow={setCrossAllow}
          />
        </div>
      ) : null}

      <VoiceQueueBar
        queue={voiceQueue}
        selfPeerId={self.peerId}
        myPosition={myQueuePosition}
        onCancel={cancelVoiceClip}
      />

      <section className="shrink-0 rounded-2xl border border-ink-line bg-ink-panel/80 p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs text-ink-muted">
            {!canSpeak
              ? "자막만 (음성 권한 없음)"
              : muted
                ? "전체 뮤트"
                : handsFree
                  ? "핸즈프리 녹음"
                  : pttHeld
                    ? "녹음 중 → 큐"
                    : "대기 (로컬 녹음 후 순차 송출)"}
          </span>
        </div>
        <LevelMeterView level={muted || !canSpeak ? 0 : level} />
        <div className="mt-2 grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!canSpeak || muted}
            className={`rounded-xl px-2 py-3 text-sm font-semibold disabled:opacity-40 ${
              pttHeld ? "bg-emerald-500 text-black" : "border border-ink-line bg-ink-bg"
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              if (!canSpeak || muted) return;
              setPttHeld(true);
            }}
            onPointerUp={() => setPttHeld(false)}
            onPointerCancel={() => setPttHeld(false)}
            onPointerLeave={() => setPttHeld(false)}
          >
            PTT
          </button>
          <button
            type="button"
            disabled={!canSpeak || muted}
            className={`rounded-xl px-2 py-3 text-sm font-semibold disabled:opacity-40 ${
              handsFree ? "bg-ink-accent text-white" : "border border-ink-line bg-ink-bg"
            }`}
            onClick={() => setHandsFree(!handsFree)}
          >
            핸즈프리
          </button>
          <button
            type="button"
            className={`rounded-xl px-2 py-3 text-sm font-semibold ${
              muted ? "bg-rose-600 text-white" : "border border-ink-line bg-ink-bg"
            }`}
            onClick={() => setMuted(!muted)}
          >
            뮤트
          </button>
        </div>
      </section>

      {moreOpen ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-2">
          <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
            <h2 className="mb-2 text-sm font-medium">설정</h2>
            <button
              type="button"
              className={`w-full rounded-xl px-3 py-3 text-sm font-semibold ${
                listenMuted
                  ? "bg-amber-500 text-black"
                  : "border border-ink-line bg-ink-bg text-ink-text"
              }`}
              onClick={() => setListenMuted(!listenMuted)}
            >
              {listenMuted ? "소리 끔(자막만) ON" : "소리 끔(자막만)"}
            </button>
            <p className="mt-1.5 text-[11px] text-ink-muted">
              원격 재생만 끕니다. 자막·상용구·내 송신은 그대로입니다.
            </p>
            {canManageRoster ? (
              <div className="mt-3">
                <TeamRosterPanel
                  serverUrl={serverUrl}
                  loginToken={loginToken}
                  joinToken={joinToken}
                  role={self.role}
                  branchPath={self.branchPath}
                />
              </div>
            ) : (
              <p className="mt-3 text-[11px] text-ink-muted">
                팀 구성은 맥·윈도우 데스크톱의 설정에서 합니다. 폰에서는 로그인만 합니다.
              </p>
            )}
            <div className="mt-3 flex items-center gap-1 text-xs">
              <span className="mr-1 text-ink-muted">자막 크기</span>
              {(["sm", "md", "lg"] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setCaptionSize(size)}
                  className={`rounded-lg px-2 py-1 ${
                    captionSize === size ? "bg-ink-accent text-white" : "bg-ink-bg text-ink-muted"
                  }`}
                >
                  {size === "sm" ? "작게" : size === "md" ? "보통" : "크게"}
                </button>
              ))}
            </div>
          </section>
          {canAllCall ? (
            <AllCallBanner
              active={room.allCallActive}
              canControl
              onStart={startAllCall}
              onStop={stopAllCall}
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-xl border border-ink-line px-3 py-2 text-sm"
              onClick={() => setDrawerOpen(true)}
            >
              참가자 {room.participants.length}
            </button>
            <button
              type="button"
              className="rounded-xl border border-ink-line px-3 py-2 text-sm"
              onClick={() => setQrOpen(true)}
            >
              QR 초대
            </button>
            <button
              type="button"
              className="rounded-xl border border-ink-line px-3 py-2 text-sm font-semibold"
              onClick={() => setMonitorOpen(true)}
            >
              모니터 모드
            </button>
          </div>
          {canTally ? (
            <TallyPanel participants={room.participants} onSet={setTally} />
          ) : null}
          <GroupMonitor
            participants={room.participants}
            selfPeerId={self.peerId}
            callFlashPeerId={callFlashPeerId}
          />
        </div>
      ) : (
        <>
          <CaptionBar
            captions={captions}
            interimCaption={interimCaption}
            interimRole={self.role}
            captionSize={captionSize}
            onCaptionSize={setCaptionSize}
            speechSupported={speechSupported}
            textValue={textCaption}
            onTextValue={setTextCaption}
            onSendText={() => {
              sendTextCaption(textCaption);
              setTextCaption("");
            }}
            showSizeControls={false}
            fillHeight
          />
          <MacroBar macros={macros} onSend={sendMacro} compact />
        </>
      )}

      <div className="sr-only" aria-hidden>
        {room.participants
          .filter((p) => p.peerId !== self.peerId)
          .map((p) => (
            <audio
              key={p.peerId}
              ref={(el) => audioRefsBind(p.peerId, el)}
              autoPlay
              playsInline
            />
          ))}
      </div>

      <ParticipantDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        participants={room.participants}
        selfPeerId={self.peerId}
        volumes={volumes}
        badges={badges}
        callFlashPeerId={callFlashPeerId}
        onVolume={setVolume}
        onCall={callPeer}
        canSetVoiceAccess={canVoiceAccess}
        onVoiceAccess={setVoiceAccess}
      />

      <QrInviteModal
        open={qrOpen}
        inviteSecret={inviteSecret}
        serverUrl={
          typeof window !== "undefined"
            ? window.localStorage.getItem("intercom.signalingURL")?.trim() ||
              window.location.origin
            : ""
        }
        onClose={() => setQrOpen(false)}
      />

      <StageMonitor
        open={monitorOpen && !isOps}
        onClose={() => setMonitorOpen(false)}
        captions={captions}
        interimCaption={interimCaption}
        interimRole={self.role}
        playing={playingClipMeta}
        roomId={room.roomId}
      />

      <SituationRoom
        open={situationOpen && isOps}
        onClose={() => setSituationOpen(false)}
        captions={captions}
        interimCaption={interimCaption}
        interimRole={self.role}
        interimBranch={self.branchPath}
        playing={playingClipMeta}
        roomId={room.roomId}
      />
    </div>
  );
}
