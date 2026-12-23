"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  ClientEvents,
  ServerEvents,
  canEnqueueVoice,
  type CaptionBroadcast,
  type CaptionSize,
  type ChannelId,
  type ConnectionBadge,
  type ConnectionFlags,
  DEFAULT_CONNECTION_FLAGS,
  type IceConfigResponse,
  type IntercomRole,
  type HostRoomResponse,
  type JoinTokenOverlapResponse,
  type JoinTokenResponse,
  type LoginResponse,
  type MacroBroadcast,
  type MacroId,
  type RoomParticipant,
  type RoomState,
  type TallyState,
  type TransmitTarget,
  type VoiceAccess,
  type VoiceClipGrantBroadcast,
  type VoiceClipPlayingBroadcast,
  type VoiceClipStopBroadcast,
  type VoiceQueueStateBroadcast,
} from "@intercom/types";
import {
  LevelMeter,
  playBeep,
  requestMicrophone,
  unlockAudioContext,
} from "@/lib/audio";
import {
  fetchMacrosPreset,
  type MacroItem,
} from "@/lib/presetsCache";
import {
  connectionsUrl,
  featuresUrl,
  hostRoomUrl,
  hostSessionUrl,
  iceConfigUrl,
  joinTokenBySecretUrl,
  joinTokenUrl,
} from "@/lib/signalingUrl";
import { saveHostInviteSecret } from "@/lib/hostSession";
import { digitsPhone, loginAccount } from "@/lib/loginAccount";
import { loadOrCreatePeerId } from "@/lib/peerStorage";
import { createSpeechRecognizer, isSpeechRecognitionSupported } from "@/lib/speech";
import {
  attachWakeLockVisibility,
  releaseWakeLock,
  requestWakeLock,
} from "@/lib/wakeLock";
import {
  VoiceClipRecorder,
  createClipPlayback,
  type ClipPlayback,
} from "@/lib/voiceClipRecorder";
import { WebRtcMesh } from "@/lib/webrtcMesh";

export interface JoinFormValues {
  serverUrl: string;
  roomId: string;
  nickname: string;
  /**
   * host: 초대자가 이 방 비밀번호를 정함(POST /host)
   * join: 입장자가 초대 비밀번호 또는 상황실 링크로 티켓(POST /join-token)
   */
  entryMode?: "host" | "join";
  /** 초대자/입장자가 입력한 방 초대 비밀번호. QR·문자 링크가 있으면 씀 */
  inviteSecret?: string;
  phone?: string;
  password?: string;
  /** 관리자 발급 상황실 링크 토큰 (?ops=) */
  opsToken?: string;
  /** POST /api/login 토큰 */
  loginToken?: string;
  role: IntercomRole;
  channel: ChannelId;
  branchPath?: string;
  parentPeerId?: string;
}

export interface CaptionLine {
  id: string;
  fromPeerId: string;
  nickname: string;
  role: IntercomRole;
  text: string;
  interim: boolean;
  at: string;
  local?: boolean;
  branchPath?: string;
}

export interface UseIntercomSessionResult {
  joined: boolean;
  joining: boolean;
  error: string | null;
  self: RoomParticipant | null;
  room: RoomState | null;
  badges: Record<string, ConnectionBadge>;
  overallBadge: ConnectionBadge;
  captions: CaptionLine[];
  interimCaption: string;
  speechSupported: boolean;
  captionSize: CaptionSize;
  setCaptionSize: (size: CaptionSize) => void;
  pttHeld: boolean;
  handsFree: boolean;
  muted: boolean;
  /** 원격 재생만 끔 — 자막·상용구·송신은 유지 */
  listenMuted: boolean;
  level: number;
  volumes: Record<string, number>;
  callFlashPeerId: string | null;
  remoteAudioAttached: number;
  join: (values: JoinFormValues) => Promise<void>;
  leave: () => void;
  /** 호스트가 받은 초대 비밀번호(QR·문자). 참가자는 입력값 */
  inviteSecret: string;
  loginToken: string;
  isHostSession: boolean;
  /** 같은 비밀번호 방이 여러 개일 때 고를 방 번호 */
  overlapRooms: string[];
  setChannel: (channel: ChannelId) => void;
  setTally: (targetPeerId: string, tally: TallyState) => void;
  startAllCall: () => void;
  stopAllCall: () => void;
  setHandsFree: (on: boolean) => void;
  setMuted: (on: boolean) => void;
  setListenMuted: (on: boolean) => void;
  setPttHeld: (held: boolean) => void;
  setVolume: (peerId: string, volume: number) => void;
  callPeer: (peerId: string) => void;
  sendMacro: (macroId: MacroId) => void;
  /** 서버 프리셋(또는 오프라인 폴백) 상용구 */
  macros: MacroItem[];
  sendTextCaption: (text: string) => void;
  setTransmitTarget: (target: TransmitTarget) => void;
  setVoiceAccess: (targetPeerId: string, access: VoiceAccess) => void;
  /** 총괄 연결 온오프 */
  connections: ConnectionFlags;
  connectionsBusy: boolean;
  setConnection: (flag: keyof ConnectionFlags, on: boolean) => void;
  voiceQueue: VoiceQueueStateBroadcast | null;
  /** 내 대기 순번(1=다음). 없으면 null. 재생 중이면 0 */
  myQueuePosition: number | null;
  cancelVoiceClip: (clipId: string) => void;
  playingClipMeta: VoiceClipPlayingBroadcast | null;
  audioRefsBind: (peerId: string, el: HTMLAudioElement | null) => void;
}

export function useIntercomSession(): UseIntercomSessionResult {
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [self, setSelf] = useState<RoomParticipant | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [badges, setBadges] = useState<Record<string, ConnectionBadge>>({});
  const [overallBadge, setOverallBadge] = useState<ConnectionBadge>("local");
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [interimCaption, setInterimCaption] = useState("");
  const [captionSize, setCaptionSize] = useState<CaptionSize>("lg");
  const [pttHeld, setPttHeldState] = useState(false);
  const [handsFree, setHandsFreeState] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [listenMuted, setListenMutedState] = useState(false);
  const [connections, setConnections] = useState<ConnectionFlags>(DEFAULT_CONNECTION_FLAGS);
  const [connectionsBusy, setConnectionsBusy] = useState(false);
  const [level, setLevel] = useState(0);
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const [callFlashPeerId, setCallFlashPeerId] = useState<string | null>(null);
  const [remoteAudioAttached, setRemoteAudioAttached] = useState(0);
  const [voiceQueue, setVoiceQueue] = useState<VoiceQueueStateBroadcast | null>(null);
  const [playingClipMeta, setPlayingClipMeta] = useState<VoiceClipPlayingBroadcast | null>(
    null,
  );
  const [macros, setMacros] = useState<MacroItem[]>([]);
  const [inviteSecret, setInviteSecret] = useState("");
  const [loginToken, setLoginToken] = useState("");
  const loginTokenRef = useRef<string>("");
  const [isHostSession, setIsHostSession] = useState(false);
  const [overlapRooms, setOverlapRooms] = useState<string[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const joinTokenRef = useRef<string | null>(null);
  const macrosRef = useRef<MacroItem[]>([]);
  const meshRef = useRef<WebRtcMesh | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const meterRef = useRef<LevelMeter | null>(null);
  const audioEls = useRef<Map<string, HTMLAudioElement>>(new Map());
  const remoteStreams = useRef<Map<string, MediaStream>>(new Map());
  const speechRef = useRef<ReturnType<typeof createSpeechRecognizer> | null>(null);
  const wakeCleanupRef = useRef<(() => void) | null>(null);
  const joinValuesRef = useRef<JoinFormValues | null>(null);
  const selfRef = useRef<RoomParticipant | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const handsFreeRef = useRef(false);
  const pttHeldRef = useRef(false);
  const mutedRef = useRef(false);
  const listenMutedRef = useRef(false);
  const volumesRef = useRef<Record<string, number>>({});
  const recorderRef = useRef<VoiceClipRecorder>(new VoiceClipRecorder());
  const pendingSpeechRef = useRef("");
  const lastCommittedSpeechRef = useRef("");
  const speechGraceUntilRef = useRef(0);
  const playbackRef = useRef<ClipPlayback | null>(null);
  const grantClipIdRef = useRef<string | null>(null);
  const enqueueBusyRef = useRef(false);

  const speechSupported = useMemo(() => isSpeechRecognitionSupported(), []);

  const pushFinalCaption = useCallback((line: CaptionLine) => {
    setCaptions((prev) => {
      const next = [...prev.filter((c) => !(c.interim && c.fromPeerId === line.fromPeerId)), line];
      return next.filter((c) => !c.interim).slice(-30).concat(next.filter((c) => c.interim));
    });
  }, []);

  const applyRemoteAudioGraph = useCallback(() => {
    const me = selfRef.current;
    const state = roomRef.current;
    if (!me || !state) return;
    for (const [peerId, el] of audioEls.current) {
      const peer = state.participants.find((p) => p.peerId === peerId);
      const stream = remoteStreams.current.get(peerId);
      if (stream && el.srcObject !== stream) {
        el.srcObject = stream;
      }
      const vol = volumesRef.current[peerId] ?? 100;
      el.volume = Math.max(0, Math.min(1, vol / 100));
      const hear =
        Boolean(peer) &&
        Boolean(meshRef.current?.canHear(peerId));
      // 소리 끔(자막만): 원격 재생만 뮤트 — 자막·상용구·송신 유지
      el.muted = !hear || listenMutedRef.current;
      void el.play().catch(() => undefined);
    }
  }, []);

  /** 로컬 녹음 중(PTT/핸즈프리) — 라이브 메시 송출과 분리. 자막 STT 게이트 */
  const isRecordingLocal = useCallback(() => {
    return !mutedRef.current && (handsFreeRef.current || pttHeldRef.current);
  }, []);

  /** 송신 중일 때만 STT — 스피커→마이크 루프백이 타인 말을 내 자막으로 올리는 것 방지 */
  const commitLocalSpeech = useCallback(
    (text: string, allowGrace: boolean) => {
      const trimmed = text.trim();
      if (!trimmed) {
        pendingSpeechRef.current = "";
        setInterimCaption("");
        return;
      }
      const recording = isRecordingLocal();
      const inGrace = allowGrace && Date.now() < speechGraceUntilRef.current;
      if (!recording && !inGrace) {
        pendingSpeechRef.current = "";
        setInterimCaption("");
        return;
      }
      if (trimmed === lastCommittedSpeechRef.current) {
        pendingSpeechRef.current = "";
        setInterimCaption("");
        return;
      }
      lastCommittedSpeechRef.current = trimmed;
      pendingSpeechRef.current = "";
      setInterimCaption("");
      socketRef.current?.emit(ClientEvents.captionText, { text: trimmed, interim: false });
      pushFinalCaption({
        id: `${Date.now()}-local`,
        fromPeerId: selfRef.current?.peerId || "local",
        nickname: selfRef.current?.nickname || "나",
        role: selfRef.current?.role || "crew",
        text: trimmed,
        interim: false,
        at: new Date().toISOString(),
        local: true,
      });
    },
    [isRecordingLocal, pushFinalCaption],
  );

  const syncSpeechCapture = useCallback(() => {
    const speech = speechRef.current;
    if (!speech) return;
    if (isRecordingLocal()) {
      speechGraceUntilRef.current = 0;
      lastCommittedSpeechRef.current = "";
      speech.start();
    } else {
      speechGraceUntilRef.current = Date.now() + 1000;
      const leftover = pendingSpeechRef.current;
      speech.stop();
      if (leftover) commitLocalSpeech(leftover, true);
      else setInterimCaption("");
    }
  }, [commitLocalSpeech, isRecordingLocal]);

  const stopClipPlayback = useCallback(async () => {
    const pb = playbackRef.current;
    playbackRef.current = null;
    grantClipIdRef.current = null;
    pb?.stop();
    await meshRef.current?.setOutboundOverride(null);
    meshRef.current?.setTransmitEnabled(false);
  }, []);

  const enqueueRecordedClip = useCallback(async () => {
    if (enqueueBusyRef.current) return;
    enqueueBusyRef.current = true;
    try {
      const clip = await recorderRef.current.stop();
      const me = selfRef.current;
      const socket = socketRef.current;
      if (!clip || !me || !socket) return;
      if (!canEnqueueVoice(me)) return;
      socket.emit(
        ClientEvents.voiceClipEnqueue,
        {
          mimeType: clip.mimeType,
          durationMs: clip.durationMs,
          audioBase64: clip.audioBase64,
        },
        (ack: { ok?: boolean; message?: string } | undefined) => {
          if (ack && ack.ok === false) {
            setError(ack.message || "음성 큐 등록 실패");
          }
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "녹음 처리 실패");
    } finally {
      enqueueBusyRef.current = false;
      // 상한 절단·핸즈프리·PTT 유지 중이면 다음 구간 계속 녹음
      if ((handsFreeRef.current || pttHeldRef.current) && !mutedRef.current) {
        recorderRef.current.start();
        syncSpeechCapture();
      }
    }
  }, [syncSpeechCapture]);

  const syncRecording = useCallback(() => {
    meshRef.current?.setMuted(mutedRef.current);
    // 라이브 PTT 송출 금지 — 큐 슬롯 grant 때만 메시 송출
    if (!grantClipIdRef.current) {
      meshRef.current?.setTransmitEnabled(false);
    }
    const want = isRecordingLocal();
    if (want) {
      if (!recorderRef.current.recording) {
        recorderRef.current.start();
      }
    } else if (recorderRef.current.recording) {
      void enqueueRecordedClip();
    }
    syncSpeechCapture();
  }, [enqueueRecordedClip, isRecordingLocal, syncSpeechCapture]);

  // 하위 호환 이름 — 녹음 동기화
  const syncTransmit = syncRecording;

  const teardown = useCallback(() => {
    speechRef.current?.stop();
    speechRef.current = null;
    wakeCleanupRef.current?.();
    wakeCleanupRef.current = null;
    void releaseWakeLock();
    void stopClipPlayback();
    void recorderRef.current.stop();
    meshRef.current?.destroy();
    meshRef.current = null;
    if (socketRef.current) {
      socketRef.current.emit(ClientEvents.roomLeave);
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    meterRef.current?.detach();
    meterRef.current = null;
    remoteStreams.current.clear();
    listenMutedRef.current = false;
    setListenMutedState(false);
    setVoiceQueue(null);
    setPlayingClipMeta(null);
    setJoined(false);
    setSelf(null);
    setRoom(null);
    setInviteSecret("");
    loginTokenRef.current = "";
    setLoginToken("");
    setIsHostSession(false);
    setConnections(DEFAULT_CONNECTION_FLAGS);
    setConnectionsBusy(false);
    selfRef.current = null;
    roomRef.current = null;
  }, [stopClipPlayback]);

  const join = useCallback(
    async (values: JoinFormValues) => {
      setJoining(true);
      setError(null);
      setOverlapRooms([]);
      joinValuesRef.current = values;
      try {
        await unlockAudioContext();
        const stream = await requestMicrophone();
        localStreamRef.current = stream;

        const ctx = await unlockAudioContext();
        meterRef.current = new LevelMeter(ctx);
        meterRef.current.attach(stream);

        let roomIdNorm = values.roomId.trim().toUpperCase();
        const opsToken = values.opsToken?.trim();
        const mode = values.entryMode === "host" ? "host" : "join";
        const secretIn = values.inviteSecret?.trim() || "";
        const loginName = values.nickname.trim();
        const loginPhone = digitsPhone(values.phone || "");
        const loginPassword = values.password?.trim() || "";
        if (!loginName || loginPhone.length < 10 || loginPassword.length < 4) {
          throw new Error("이름·전화번호·비밀번호를 입력하세요");
        }
        let mintedLogin: LoginResponse | null = null;
        const loginNow = async () => {
          mintedLogin = await loginAccount(
            values.serverUrl,
            loginName,
            loginPhone,
            loginPassword,
          );
          values.nickname = mintedLogin.name;
          values.loginToken = mintedLogin.token;
        };
        // 첫 로그인은 열린 방 비밀번호가 필요하므로 총괄은 방을 연 뒤에 로그인한다.
        if (mode === "host" && !opsToken) {
          /* 아래에서 host 티켓을 받은 뒤 로그인 */
        } else {
          await loginNow();
        }
        const tokenUrl = opsToken
          ? joinTokenUrl(values.serverUrl, roomIdNorm)
          : mode === "host"
            ? roomIdNorm
              ? hostRoomUrl(values.serverUrl, roomIdNorm)
              : hostSessionUrl(values.serverUrl)
            : joinTokenBySecretUrl(values.serverUrl);
        const tokenRes = await fetch(tokenUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            opsToken
              ? { opsToken, source: "smartcomm" }
              : mode === "host"
                ? {
                    inviteSecret: loginPassword || secretIn || undefined,
                    roomId: roomIdNorm || undefined,
                    source: "smartcomm",
                  }
                : {
                    name: loginName,
                    phone: loginPhone,
                    password: loginPassword,
                    inviteSecret: secretIn || undefined,
                    roomId: roomIdNorm || undefined,
                    source: "smartcomm",
                  },
          ),
          signal: AbortSignal.timeout(12000),
        });
        const tokenBody = (await tokenRes.json().catch(() => ({}))) as
          | JoinTokenResponse
          | HostRoomResponse
          | JoinTokenOverlapResponse
          | { ok?: false; message?: string; code?: string; rooms?: Array<{ roomId?: string }> };
        if (
          tokenRes.status === 409 &&
          "code" in tokenBody &&
          tokenBody.code === "invite_overlap"
        ) {
          const rooms = (tokenBody.rooms || [])
            .map((r) => String(r.roomId || "").trim().toUpperCase())
            .filter(Boolean);
          setOverlapRooms(rooms);
          throw new Error(
            ("message" in tokenBody && tokenBody.message) ||
              "같은 비밀번호의 방이 여러 개입니다. 목록에서 고르세요",
          );
        }
        if (!tokenRes.ok || !("token" in tokenBody) || !tokenBody.token) {
          throw new Error(
            ("message" in tokenBody && tokenBody.message) ||
              (opsToken
                ? "상황실 링크로 입장하지 못했습니다 (링크·만료를 확인하세요)"
                : mode === "host"
                  ? "세션을 시작하지 못했습니다"
                  : "입장 티켓을 받지 못했습니다 (초대 비밀번호를 확인하세요)"),
          );
        }
        joinTokenRef.current = tokenBody.token;
        if (mode === "host" && !opsToken) {
          await loginNow();
        }
        const tokenLogin =
          "loginToken" in tokenBody && typeof tokenBody.loginToken === "string"
            ? tokenBody.loginToken
            : "";
        loginTokenRef.current = values.loginToken?.trim() || tokenLogin;
        setLoginToken(loginTokenRef.current);
        if ("roomId" in tokenBody && tokenBody.roomId) {
          roomIdNorm = String(tokenBody.roomId).trim().toUpperCase();
        }
        const secretOut =
          ("inviteSecret" in tokenBody && tokenBody.inviteSecret
            ? String(tokenBody.inviteSecret)
            : secretIn) || "";
        values.roomId = roomIdNorm;
        values.inviteSecret = secretOut;
        joinValuesRef.current = values;
        setInviteSecret(secretOut);
        setIsHostSession(mode === "host" && !opsToken);
        if (mode === "host" && secretOut) saveHostInviteSecret(secretOut);

        const peerId = loadOrCreatePeerId();
        const iceRes = await fetch(
          iceConfigUrl(values.serverUrl, peerId, tokenBody.token, roomIdNorm),
          { signal: AbortSignal.timeout(12000) },
        );
        if (!iceRes.ok) throw new Error("ICE 설정을 가져오지 못했습니다");
        const iceConfig = (await iceRes.json()) as IceConfigResponse;

        const presetMacros = await fetchMacrosPreset(values.serverUrl, values.role);
        macrosRef.current = presetMacros;
        setMacros(presetMacros);

        let roleTreeEnabled = false;
        try {
          const featRes = await fetch(featuresUrl(values.serverUrl), {
            signal: AbortSignal.timeout(8000),
          });
          if (featRes.ok) {
            const feat = (await featRes.json()) as { roleTree?: boolean };
            roleTreeEnabled = Boolean(feat.roleTree);
          }
        } catch {
          /* 구버전 서버 — 가지 음성 off */
        }

        await requestWakeLock();
        wakeCleanupRef.current = attachWakeLockVisibility();

        const socket = io(values.serverUrl, {
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 800,
          reconnectionDelayMax: 5000,
        });
        socketRef.current = socket;

        const mesh = new WebRtcMesh({
          onRemoteStream: (peerId, remoteStream) => {
            remoteStreams.current.set(peerId, remoteStream);
            setRemoteAudioAttached((n) => n + 1);
            applyRemoteAudioGraph();
          },
          onRemoteStreamGone: (peerId) => {
            remoteStreams.current.delete(peerId);
            const el = audioEls.current.get(peerId);
            if (el) el.srcObject = null;
            setRemoteAudioAttached((n) => n + 1);
          },
          onBadge: (peerId, badge) => {
            setBadges((prev) => ({ ...prev, [peerId]: badge }));
          },
          onOverallBadge: (badge) => setOverallBadge(badge),
          sendOffer: (toPeerId, sdp) => {
            socket.emit(ClientEvents.signalOffer, { toPeerId, sdp });
          },
          sendAnswer: (toPeerId, sdp) => {
            socket.emit(ClientEvents.signalAnswer, { toPeerId, sdp });
          },
          sendIce: (toPeerId, candidate) => {
            socket.emit(ClientEvents.signalIce, { toPeerId, candidate });
          },
        });
        meshRef.current = mesh;
        mesh.setRoleTreeEnabled(roleTreeEnabled);
        await mesh.setIceFromConfig(iceConfig);
        mesh.setLocalStream(stream);
        recorderRef.current.attach(stream);
        recorderRef.current.setAutoStopHandler(() => {
          void enqueueRecordedClip();
        });

        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("서버 연결 시간 초과")), 12000);
          socket.once("connect", () => {
            clearTimeout(timer);
            resolve();
          });
          socket.once("connect_error", (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });

        const ack = await new Promise<{
          ok: boolean;
          self?: RoomParticipant;
          room?: RoomState;
          message?: string;
        }>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("입장 응답 시간 초과")), 12000);
          socket.emit(
            ClientEvents.roomJoin,
            {
              roomId: roomIdNorm,
              nickname: values.nickname.trim(),
              role: values.role,
              channel: values.channel,
              joinToken: joinTokenRef.current!,
              loginToken: loginTokenRef.current || undefined,
              peerId,
              branchPath: values.branchPath,
              parentPeerId: values.parentPeerId,
              source: "smartcomm",
            },
            (res: { ok: boolean; self?: RoomParticipant; room?: RoomState; message?: string }) => {
              clearTimeout(timer);
              resolve(res);
            },
          );
        });

        if (!ack.ok || !ack.self || !ack.room) {
          throw new Error(ack.message || "입장에 실패했습니다");
        }

        selfRef.current = ack.self;
        roomRef.current = ack.room;
        setSelf(ack.self);
        setRoom(ack.room);
        if (ack.room.connections) setConnections(ack.room.connections);
        mesh.setSelf(ack.self);
        mesh.setRoomMeta(ack.room.hostPeerId, ack.room.allCallActive);
        mesh.syncPeers(ack.room.participants);
        syncTransmit();
        setJoined(true);

        socket.on("disconnect", () => {
          setOverallBadge("reconnecting");
        });

        socket.on("reconnect", () => {
          const v = joinValuesRef.current;
          if (!v) return;
          void (async () => {
            try {
              const rid = v.roomId.trim().toUpperCase();
              const ops = v.opsToken?.trim();
              const mode = v.entryMode === "host" ? "host" : "join";
              const tokenUrl = ops
                ? joinTokenUrl(v.serverUrl, rid)
                : mode === "host"
                  ? hostSessionUrl(v.serverUrl)
                  : joinTokenBySecretUrl(v.serverUrl);
              const tr = await fetch(tokenUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(
                  ops
                    ? { opsToken: ops }
                    : mode === "host"
                      ? {
                          inviteSecret: v.password?.trim() || v.inviteSecret || undefined,
                          roomId: v.roomId.trim() || undefined,
                          source: "smartcomm",
                        }
                      : {
                          name: v.nickname.trim(),
                          phone: digitsPhone(v.phone || ""),
                          password: v.password?.trim() || "",
                          inviteSecret: v.inviteSecret || undefined,
                          roomId: v.roomId.trim() || undefined,
                          source: "smartcomm",
                        },
                ),
                signal: AbortSignal.timeout(12000),
              });
              const tb = (await tr.json()) as JoinTokenResponse | HostRoomResponse;
              if (!tr.ok || !tb.token) throw new Error("재입장 티켓 실패");
              joinTokenRef.current = tb.token;
              if (!ops && v.nickname.trim() && digitsPhone(v.phone || "").length >= 10 && (v.password || "").trim().length >= 4) {
                const login = await loginAccount(
                  v.serverUrl,
                  v.nickname,
                  v.phone || "",
                  v.password || "",
                );
                loginTokenRef.current = login.token;
                setLoginToken(login.token);
                v.loginToken = login.token;
                v.nickname = login.name;
              } else if ("loginToken" in tb && tb.loginToken) {
                loginTokenRef.current = String(tb.loginToken);
                setLoginToken(loginTokenRef.current);
              }
              if (tb.roomId) v.roomId = tb.roomId;
              if ("inviteSecret" in tb && tb.inviteSecret) {
                v.inviteSecret = tb.inviteSecret;
                setInviteSecret(tb.inviteSecret);
              }
            } catch {
              setError("재입장 티켓을 받지 못했습니다");
              return;
            }
            const timer = setTimeout(() => {
              setError("재입장 응답 시간 초과");
            }, 12000);
            socket.emit(
              ClientEvents.roomJoin,
              {
                roomId: v.roomId.trim().toUpperCase(),
                nickname: v.nickname.trim(),
                role: v.role,
                channel: selfRef.current?.channel || v.channel,
                joinToken: joinTokenRef.current!,
                loginToken: loginTokenRef.current || undefined,
                peerId: loadOrCreatePeerId(),
                branchPath: selfRef.current?.branchPath || v.branchPath,
                parentPeerId: selfRef.current?.parentPeerId || v.parentPeerId,
                source: "smartcomm",
              },
              (res: { ok: boolean; self?: RoomParticipant; room?: RoomState }) => {
                clearTimeout(timer);
                if (!res?.ok || !res.self || !res.room) return;
                selfRef.current = res.self;
                roomRef.current = res.room;
                setSelf(res.self);
                setRoom(res.room);
                if (res.room.connections) setConnections(res.room.connections);
                mesh.setSelf(res.self);
                mesh.setRoomMeta(res.room.hostPeerId, res.room.allCallActive);
                mesh.syncPeers(res.room.participants);
                applyRemoteAudioGraph();
              },
            );
          })();
        });

        socket.on(
          ServerEvents.connectionsState,
          (payload: { connections?: ConnectionFlags }) => {
            if (payload?.connections) setConnections(payload.connections);
          },
        );

        socket.on(ServerEvents.roomState, (state: RoomState) => {
          if (state.connections) setConnections(state.connections);
          roomRef.current = state;
          setRoom(state);
          const me = state.participants.find((p) => p.peerId === selfRef.current?.peerId);
          if (me) {
            selfRef.current = me;
            setSelf(me);
            mesh.setSelf(me);
          }
          mesh.setRoomMeta(state.hostPeerId, state.allCallActive);
          mesh.syncPeers(state.participants);
          applyRemoteAudioGraph();
        });

        socket.on(ServerEvents.peerJoined, (payload: { peer: RoomParticipant; room: RoomState }) => {
          roomRef.current = payload.room;
          setRoom(payload.room);
          mesh.setRoomMeta(payload.room.hostPeerId, payload.room.allCallActive);
          mesh.syncPeers(payload.room.participants);
          applyRemoteAudioGraph();
        });

        socket.on(ServerEvents.peerLeft, (payload: { peerId: string; room: RoomState }) => {
          roomRef.current = payload.room;
          setRoom(payload.room);
          mesh.removePeer(payload.peerId);
          mesh.setRoomMeta(payload.room.hostPeerId, payload.room.allCallActive);
          mesh.syncPeers(payload.room.participants);
          applyRemoteAudioGraph();
        });

        socket.on(ServerEvents.peerUpdated, (payload: { peer: RoomParticipant }) => {
          setRoom((prev) => {
            if (!prev) return prev;
            const participants = prev.participants.map((p) =>
              p.peerId === payload.peer.peerId ? payload.peer : p,
            );
            const next = { ...prev, participants };
            roomRef.current = next;
            mesh.setParticipants(participants);
            if (payload.peer.peerId === selfRef.current?.peerId) {
              selfRef.current = payload.peer;
              setSelf(payload.peer);
              mesh.setSelf(payload.peer);
            }
            return next;
          });
          applyRemoteAudioGraph();
        });

        socket.on(ServerEvents.hostChanged, (payload: { hostPeerId: string | null; room: RoomState }) => {
          roomRef.current = payload.room;
          setRoom(payload.room);
          mesh.setRoomMeta(payload.room.hostPeerId, payload.room.allCallActive);
          mesh.syncPeers(payload.room.participants);
        });

        socket.on(ServerEvents.allCallStarted, (payload: { room: RoomState }) => {
          roomRef.current = payload.room;
          setRoom(payload.room);
          mesh.setRoomMeta(payload.room.hostPeerId, true);
          applyRemoteAudioGraph();
          void playBeep(990, 160, 0.1);
        });

        socket.on(ServerEvents.allCallStopped, (payload: { room: RoomState }) => {
          roomRef.current = payload.room;
          setRoom(payload.room);
          mesh.setRoomMeta(payload.room.hostPeerId, false);
          applyRemoteAudioGraph();
        });

        socket.on(ServerEvents.captionText, (payload: CaptionBroadcast) => {
          const mine = payload.fromPeerId === selfRef.current?.peerId;
          // 내 자막은 로컬 STT/텍스트에서 이미 넣음 — 서버 에코는 중복 방지로 무시
          if (mine) {
            if (!payload.interim) setInterimCaption("");
            return;
          }
          const line: CaptionLine = {
            id: `${payload.at}-${payload.fromPeerId}-${payload.interim ? "i" : "f"}`,
            fromPeerId: payload.fromPeerId,
            nickname: payload.nickname,
            role: payload.role,
            text: payload.text,
            interim: payload.interim,
            at: payload.at,
            branchPath: payload.branchPath,
          };
          if (payload.interim) {
            setCaptions((prev) => {
              const without = prev.filter(
                (c) => !(c.interim && c.fromPeerId === payload.fromPeerId),
              );
              return [...without, line];
            });
          } else {
            pushFinalCaption({ ...line, interim: false });
          }
        });

        socket.on(ServerEvents.macro, (payload: MacroBroadcast) => {
          // 내가 보낸 매크로는 sendMacro에서 이미 표시
          if (payload.fromPeerId === selfRef.current?.peerId) return;
          void playBeep(660, 100, 0.09);
          pushFinalCaption({
            id: `${payload.at}-macro-${payload.macroId}`,
            fromPeerId: payload.fromPeerId,
            nickname: payload.nickname,
            role: payload.role,
            text: `[${payload.label}]`,
            interim: false,
            at: payload.at,
          });
        });

        socket.on(ServerEvents.callPing, async (payload: { fromPeerId: string; nickname: string }) => {
          setCallFlashPeerId(payload.fromPeerId);
          void playBeep(1200, 90, 0.12);
          if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
          window.setTimeout(() => setCallFlashPeerId(null), 3000);
        });

        socket.on(ServerEvents.signalOffer, (payload: { fromPeerId: string; sdp: string }) => {
          void mesh.handleOffer(payload.fromPeerId, payload.sdp);
        });
        socket.on(ServerEvents.signalAnswer, (payload: { fromPeerId: string; sdp: string }) => {
          void mesh.handleAnswer(payload.fromPeerId, payload.sdp);
        });
        socket.on(
          ServerEvents.signalIce,
          (payload: { fromPeerId: string; candidate: import("@intercom/types").RTCIceCandidateInit | null }) => {
            void mesh.handleIce(payload.fromPeerId, payload.candidate);
          },
        );

        socket.on(ServerEvents.error, (payload: { message?: string }) => {
          if (payload?.message) setError(payload.message);
        });

        socket.on(ServerEvents.voiceQueueState, (state: VoiceQueueStateBroadcast) => {
          setVoiceQueue(state);
        });

        socket.on(ServerEvents.voiceClipPlaying, (payload: VoiceClipPlayingBroadcast) => {
          setPlayingClipMeta(payload);
        });

        socket.on(ServerEvents.voiceClipStop, (payload: VoiceClipStopBroadcast) => {
          setPlayingClipMeta((prev) => (prev?.clipId === payload.clipId ? null : prev));
          if (grantClipIdRef.current === payload.clipId) {
            void stopClipPlayback();
          }
        });

        socket.on(ServerEvents.voiceClipGrant, (payload: VoiceClipGrantBroadcast) => {
          void (async () => {
            try {
              await stopClipPlayback();
              grantClipIdRef.current = payload.clipId;
              const playback = await createClipPlayback(payload.audioBase64, payload.mimeType);
              playbackRef.current = playback;
              await mesh.setOutboundOverride(playback.outboundTrack);
              mesh.setTransmitEnabled(true);
              await playback.ended;
              if (grantClipIdRef.current === payload.clipId) {
                socket.emit(ClientEvents.voiceClipEnded, { clipId: payload.clipId });
                await stopClipPlayback();
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : "클립 송출 실패");
              socket.emit(ClientEvents.voiceClipEnded, { clipId: payload.clipId });
              await stopClipPlayback();
            }
          })();
        });

        if (speechSupported) {
          speechRef.current = createSpeechRecognizer({
            onInterim: (text) => {
              // 루프백·지연 결과 무시 — 로컬 녹음(PTT/핸즈프리) 중만 자막 송신
              if (!isRecordingLocal() && Date.now() >= speechGraceUntilRef.current) return;
              pendingSpeechRef.current = text;
              setInterimCaption(text);
              socket.emit(ClientEvents.captionText, { text, interim: true });
            },
            onFinal: (text) => {
              commitLocalSpeech(text, true);
            },
          });
          // 입장 직후 상시 STT 금지 — syncTransmit(송신 시)에서 start
          syncSpeechCapture();
        }
      } catch (err) {
        teardown();
        setError(err instanceof Error ? err.message : "입장 실패");
      } finally {
        setJoining(false);
      }
    },
    [
      applyRemoteAudioGraph,
      commitLocalSpeech,
      enqueueRecordedClip,
      isRecordingLocal,
      pushFinalCaption,
      speechSupported,
      stopClipPlayback,
      syncSpeechCapture,
      syncTransmit,
      teardown,
    ],
  );

  const leave = useCallback(() => {
    teardown();
  }, [teardown]);

  const setChannel = useCallback((channel: ChannelId) => {
    socketRef.current?.emit(ClientEvents.channelSet, { channel });
    setSelf((prev) => (prev ? { ...prev, channel } : prev));
    if (selfRef.current) {
      selfRef.current = { ...selfRef.current, channel };
      meshRef.current?.setSelf(selfRef.current);
    }
    applyRemoteAudioGraph();
  }, [applyRemoteAudioGraph]);

  const setTally = useCallback((targetPeerId: string, tally: TallyState) => {
    socketRef.current?.emit(ClientEvents.tallySet, { targetPeerId, tally });
  }, []);

  const startAllCall = useCallback(() => {
    socketRef.current?.emit(ClientEvents.allCallStart);
  }, []);

  const stopAllCall = useCallback(() => {
    socketRef.current?.emit(ClientEvents.allCallStop);
  }, []);

  const setHandsFree = useCallback((on: boolean) => {
    handsFreeRef.current = on;
    setHandsFreeState(on);
    syncTransmit();
  }, [syncTransmit]);

  const setMuted = useCallback((on: boolean) => {
    mutedRef.current = on;
    setMutedState(on);
    socketRef.current?.emit(ClientEvents.muteSet, { muted: on });
    syncTransmit();
  }, [syncTransmit]);

  const setListenMuted = useCallback((on: boolean) => {
    listenMutedRef.current = on;
    setListenMutedState(on);
    applyRemoteAudioGraph();
  }, [applyRemoteAudioGraph]);

  const setPttHeld = useCallback((held: boolean) => {
    pttHeldRef.current = held;
    setPttHeldState(held);
    syncTransmit();
  }, [syncTransmit]);

  const setVolume = useCallback((peerId: string, volume: number) => {
    const v = Math.max(0, Math.min(100, volume));
    volumesRef.current = { ...volumesRef.current, [peerId]: v };
    setVolumes(volumesRef.current);
    applyRemoteAudioGraph();
  }, [applyRemoteAudioGraph]);

  const callPeer = useCallback((peerId: string) => {
    socketRef.current?.emit(ClientEvents.callPing, { toPeerId: peerId });
    void playBeep(880, 80, 0.08);
  }, []);

  const sendMacro = useCallback((macroId: MacroId) => {
    socketRef.current?.emit(ClientEvents.macroSend, { macroId });
    void playBeep(720, 90, 0.09);
    const label =
      macrosRef.current.find((m) => m.id === macroId)?.label ?? macroId;
    pushFinalCaption({
      id: `${Date.now()}-macro-local`,
      fromPeerId: selfRef.current?.peerId || "local",
      nickname: selfRef.current?.nickname || "나",
      role: selfRef.current?.role || "crew",
      text: `[${label}]`,
      interim: false,
      at: new Date().toISOString(),
      local: true,
    });
  }, [pushFinalCaption]);

  const sendTextCaption = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    socketRef.current?.emit(ClientEvents.captionText, { text: trimmed, interim: false });
    pushFinalCaption({
      id: `${Date.now()}-text`,
      fromPeerId: selfRef.current?.peerId || "local",
      nickname: selfRef.current?.nickname || "나",
      role: selfRef.current?.role || "crew",
      text: trimmed,
      interim: false,
      at: new Date().toISOString(),
      local: true,
    });
  }, [pushFinalCaption]);

  const setTransmitTarget = useCallback((target: TransmitTarget) => {
    socketRef.current?.emit(ClientEvents.transmitTargetSet, { target });
    setSelf((prev) => {
      if (!prev) return prev;
      const next = { ...prev, transmitTarget: target };
      selfRef.current = next;
      meshRef.current?.setSelf(next);
      return next;
    });
    setRoom((prev) => {
      if (!prev || !selfRef.current) return prev;
      const participants = prev.participants.map((p) =>
        p.peerId === selfRef.current!.peerId ? { ...p, transmitTarget: target } : p,
      );
      const next = { ...prev, participants };
      roomRef.current = next;
      meshRef.current?.setParticipants(participants);
      return next;
    });
    applyRemoteAudioGraph();
  }, [applyRemoteAudioGraph]);

  const setVoiceAccess = useCallback((targetPeerId: string, access: VoiceAccess) => {
    socketRef.current?.emit(ClientEvents.voiceAccessSet, { targetPeerId, access });
  }, []);

  const setConnection = useCallback((flag: keyof ConnectionFlags, on: boolean) => {
    const token = joinTokenRef.current;
    const values = joinValuesRef.current;
    const roomId = values?.roomId?.trim().toUpperCase() || roomRef.current?.roomId;
    if (!token || !values?.serverUrl || !roomId) return;
    if (selfRef.current?.role !== "lead") return;
    setConnectionsBusy(true);
    void fetch(connectionsUrl(values.serverUrl, token, roomId), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        joinToken: token,
        roomId,
        connections: { [flag]: on },
      }),
      signal: AbortSignal.timeout(12000),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          connections?: ConnectionFlags;
          message?: string;
        };
        if (!res.ok || !body.connections) {
          throw new Error(body.message || "연결 설정을 바꾸지 못했습니다");
        }
        setConnections(body.connections);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "연결 설정을 바꾸지 못했습니다");
      })
      .finally(() => setConnectionsBusy(false));
  }, []);

  const cancelVoiceClip = useCallback((clipId: string) => {
    socketRef.current?.emit(ClientEvents.voiceClipCancel, { clipId });
  }, []);

  const myQueuePosition = useMemo(() => {
    const me = self?.peerId;
    if (!me || !voiceQueue) return null;
    if (voiceQueue.playing?.fromPeerId === me) return 0;
    const mine = voiceQueue.waiting.filter((c) => c.fromPeerId === me);
    if (mine.length === 0) return null;
    return Math.min(...mine.map((c) => c.position));
  }, [self?.peerId, voiceQueue]);

  const audioRefsBind = useCallback((peerId: string, el: HTMLAudioElement | null) => {
    if (!el) {
      audioEls.current.delete(peerId);
      return;
    }
    audioEls.current.set(peerId, el);
    applyRemoteAudioGraph();
  }, [applyRemoteAudioGraph]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (meterRef.current) setLevel(meterRef.current.read());
    }, 80);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      if (!pttHeldRef.current) setPttHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      setPttHeld(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [setPttHeld]);

  useEffect(() => () => teardown(), [teardown]);

  return {
    joined,
    joining,
    error,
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
    remoteAudioAttached,
    join,
    leave,
    inviteSecret,
    loginToken,
    isHostSession,
    overlapRooms,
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
    setVoiceAccess,
    connections,
    connectionsBusy,
    setConnection,
    voiceQueue,
    myQueuePosition,
    cancelVoiceClip,
    playingClipMeta,
    audioRefsBind,
  };
}
