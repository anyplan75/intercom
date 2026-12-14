"use client";

import { useState } from "react";
import { ROLE_LABELS, type RoomParticipant } from "@intercom/types";
import type { UseIntercomSessionResult } from "@/hooks/useIntercomSession";
import { AllCallBanner } from "./AllCallBanner";
import { CaptionBar } from "./CaptionBar";
import { ChannelTabs } from "./ChannelTabs";
import { ConnectionBadgeView } from "./ConnectionBadgeView";
import { LevelMeterView } from "./LevelMeterView";
import { MacroBar } from "./MacroBar";
import { ParticipantDrawer } from "./ParticipantDrawer";
import { QrInviteModal } from "./QrInviteModal";
import { TallyPanel } from "./TallyPanel";

function tallyClass(p: RoomParticipant): string {
  if (p.tally === "preview") return "tally-preview";
  if (p.tally === "program") return "tally-program";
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
    setPttHeld,
    setVolume,
    callPeer,
    sendMacro,
    sendTextCaption,
    audioRefsBind,
  } = session;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [textCaption, setTextCaption] = useState("");

  if (!self || !room) return null;

  const canTally = self.role === "director" || self.role === "switcher";
  const canAllCall = self.role === "director";

  return (
    <div className={`mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-3 px-3 py-4 ${tallyClass(self)}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-line bg-ink-panel/90 px-3 py-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-ink-muted">Room {room.roomId}</p>
          <h1 className="text-lg font-semibold">
            {self.nickname} · {ROLE_LABELS[self.role]}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ConnectionBadgeView badge={overallBadge} />
          <button
            type="button"
            className="rounded-xl border border-ink-line px-3 py-1.5 text-sm"
            onClick={() => setDrawerOpen(true)}
          >
            참가자 {room.participants.length}
          </button>
          <button
            type="button"
            className="rounded-xl border border-ink-line px-3 py-1.5 text-sm"
            onClick={() => setQrOpen(true)}
          >
            QR 초대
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

      <AllCallBanner
        active={room.allCallActive}
        canControl={canAllCall}
        onStart={startAllCall}
        onStop={stopAllCall}
      />

      <ChannelTabs active={self.channel} onChange={setChannel} />

      <section className="rounded-2xl border border-ink-line bg-ink-panel/80 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-medium">송신</h2>
          <span className="text-xs text-ink-muted">
            {muted ? "전체 뮤트" : handsFree ? "핸즈프리" : pttHeld ? "PTT ON" : "대기"}
          </span>
        </div>
        <LevelMeterView level={muted ? 0 : level} />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            className={`rounded-xl px-3 py-3 text-sm font-semibold ${
              pttHeld ? "bg-emerald-500 text-black" : "bg-ink-bg text-ink-text border border-ink-line"
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              setPttHeld(true);
            }}
            onPointerUp={() => setPttHeld(false)}
            onPointerCancel={() => setPttHeld(false)}
            onPointerLeave={() => setPttHeld(false)}
          >
            PTT 홀드
          </button>
          <button
            type="button"
            className={`rounded-xl px-3 py-3 text-sm font-semibold ${
              handsFree ? "bg-ink-accent text-white" : "border border-ink-line bg-ink-bg"
            }`}
            onClick={() => setHandsFree(!handsFree)}
          >
            핸즈프리
          </button>
          <button
            type="button"
            className={`rounded-xl px-3 py-3 text-sm font-semibold ${
              muted ? "bg-rose-600 text-white" : "border border-ink-line bg-ink-bg"
            }`}
            onClick={() => setMuted(!muted)}
          >
            전체뮤트
          </button>
          <div className="flex items-center justify-center rounded-xl border border-ink-line bg-ink-bg px-2 text-center text-xs text-ink-muted">
            Space = PTT
          </div>
        </div>
      </section>

      <MacroBar role={self.role} onSend={sendMacro} />

      <CaptionBar
        captions={captions}
        interimCaption={interimCaption}
        captionSize={captionSize}
        onCaptionSize={setCaptionSize}
        speechSupported={speechSupported}
        textValue={textCaption}
        onTextValue={setTextCaption}
        onSendText={() => {
          sendTextCaption(textCaption);
          setTextCaption("");
        }}
      />

      {canTally ? (
        <TallyPanel participants={room.participants} onSet={setTally} />
      ) : null}

      <section className="rounded-2xl border border-ink-line bg-ink-panel/60 p-3">
        <h2 className="mb-2 text-sm font-medium">현장 참가자</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {room.participants.map((p) => (
            <div
              key={p.peerId}
              className={`rounded-xl border border-ink-line bg-ink-bg px-3 py-2 ${tallyClass(p)} ${
                callFlashPeerId === p.peerId ? "call-flash" : ""
              }`}
            >
              <p className="truncate text-sm font-medium">
                {p.nickname}
                {p.peerId === self.peerId ? " (나)" : ""}
              </p>
              <p className="text-[11px] text-ink-muted">
                {ROLE_LABELS[p.role]} · {p.channel}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 원격 오디오 엘리먼트 */}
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
      />

      <QrInviteModal open={qrOpen} roomId={room.roomId} onClose={() => setQrOpen(false)} />
    </div>
  );
}
