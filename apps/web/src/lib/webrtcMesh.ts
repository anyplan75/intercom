import type {
  ConnectionBadge,
  IceConfigResponse,
  IceServer,
  RoomParticipant,
  RTCIceCandidateInit,
} from "@intercom/types";
import { shouldHearPeer } from "./channelAudio";

export interface MeshCallbacks {
  onRemoteStream: (peerId: string, stream: MediaStream) => void;
  onRemoteStreamGone: (peerId: string) => void;
  onBadge: (peerId: string, badge: ConnectionBadge) => void;
  onOverallBadge: (badge: ConnectionBadge) => void;
  sendOffer: (toPeerId: string, sdp: string) => void;
  sendAnswer: (toPeerId: string, sdp: string) => void;
  sendIce: (toPeerId: string, candidate: RTCIceCandidateInit | null) => void;
}

interface PeerLink {
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceRestartTimer: ReturnType<typeof setTimeout> | null;
}

function shouldCreateOffer(
  localPeerId: string,
  remotePeerId: string,
  hostPeerId: string | null,
): boolean {
  if (hostPeerId === localPeerId) return true;
  if (hostPeerId === remotePeerId) return false;
  return localPeerId < remotePeerId;
}

async function detectBadge(pc: RTCPeerConnection): Promise<ConnectionBadge> {
  const state = pc.iceConnectionState;
  if (state === "checking" || state === "disconnected" || state === "new") {
    return "reconnecting";
  }
  if (state === "failed" || state === "closed") {
    return "reconnecting";
  }
  try {
    const stats = await pc.getStats();
    let selectedId: string | undefined;
    stats.forEach((report) => {
      if (report.type === "transport") {
        const t = report as RTCStats & { selectedCandidatePairId?: string };
        if (t.selectedCandidatePairId) selectedId = t.selectedCandidatePairId;
      }
    });
    let localCandId: string | undefined;
    stats.forEach((report) => {
      if (report.type === "candidate-pair") {
        const pair = report as RTCStats & {
          id: string;
          selected?: boolean;
          nominated?: boolean;
          localCandidateId?: string;
          state?: string;
        };
        const isSelected =
          pair.id === selectedId || pair.selected === true || pair.nominated === true;
        if (isSelected && pair.localCandidateId) {
          localCandId = pair.localCandidateId;
        }
      }
    });
    if (localCandId) {
      let relay = false;
      stats.forEach((report) => {
        if (report.id === localCandId && report.type === "local-candidate") {
          const cand = report as RTCStats & { candidateType?: string };
          if (cand.candidateType === "relay") relay = true;
        }
      });
      return relay ? "relay" : "local";
    }
  } catch {
    /* ignore */
  }
  return "local";
}

export class WebRtcMesh {
  private links = new Map<string, PeerLink>();
  private iceServers: IceServer[] = [];
  private localStream: MediaStream | null = null;
  private self: RoomParticipant | null = null;
  private hostPeerId: string | null = null;
  private allCallActive = false;
  /** enterprise 가지 음성 — GET /api/features.roleTree */
  private roleTreeEnabled = false;
  private participants = new Map<string, RoomParticipant>();
  private transmitEnabled = false;
  private muted = false;
  /** 큐 클립 송출 중이면 마이크 대신 이 트랙을 내보냄 */
  private outboundOverride: MediaStreamTrack | null = null;
  private destroyed = false;
  private badgePoll: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly callbacks: MeshCallbacks) {
    this.badgePoll = setInterval(() => {
      void this.refreshBadges();
    }, 2000);
  }

  async setIceFromConfig(config: IceConfigResponse): Promise<void> {
    this.iceServers = config.iceServers;
  }

  setLocalStream(stream: MediaStream): void {
    this.localStream = stream;
    for (const link of this.links.values()) {
      this.syncLocalTracks(link.pc);
    }
  }

  setSelf(self: RoomParticipant): void {
    this.self = self;
    this.applyChannelAudio();
  }

  setRoomMeta(hostPeerId: string | null, allCallActive: boolean): void {
    this.hostPeerId = hostPeerId;
    this.allCallActive = allCallActive;
    this.applyChannelAudio();
  }

  setParticipants(list: RoomParticipant[]): void {
    this.participants.clear();
    for (const p of list) this.participants.set(p.peerId, p);
    this.applyChannelAudio();
  }

  setTransmitEnabled(enabled: boolean): void {
    this.transmitEnabled = enabled;
    this.syncAllSenderEnabled();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncAllSenderEnabled();
  }

  /** 음성 큐 슬롯 송출: 클립 트랙으로 교체. null이면 마이크 복귀 */
  async setOutboundOverride(track: MediaStreamTrack | null): Promise<void> {
    this.outboundOverride = track;
    await this.applyOutboundTrack();
    this.syncAllSenderEnabled();
  }

  private async applyOutboundTrack(): Promise<void> {
    const track =
      this.outboundOverride || this.localStream?.getAudioTracks()[0] || null;
    for (const link of this.links.values()) {
      const sender = link.pc.getSenders().find((s) => !s.track || s.track.kind === "audio");
      if (sender) {
        try {
          await sender.replaceTrack(track);
        } catch {
          /* ignore */
        }
      } else if (track && this.localStream) {
        link.pc.addTrack(track, this.localStream);
      }
    }
  }

  private syncAllSenderEnabled(): void {
    const live = (this.transmitEnabled || Boolean(this.outboundOverride)) && !this.muted;
    if (this.outboundOverride) {
      this.outboundOverride.enabled = live;
      for (const track of this.localStream?.getAudioTracks() || []) {
        track.enabled = false;
      }
      return;
    }
    for (const track of this.localStream?.getAudioTracks() || []) {
      track.enabled = live;
    }
  }

  async ensurePeer(remote: RoomParticipant): Promise<void> {
    if (!this.self || remote.peerId === this.self.peerId || this.destroyed) return;
    if (this.links.has(remote.peerId)) return;

    const polite = !shouldCreateOffer(this.self.peerId, remote.peerId, this.hostPeerId);
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceTransportPolicy: "all",
      bundlePolicy: "max-bundle",
    });

    const link: PeerLink = {
      pc,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      iceRestartTimer: null,
    };
    this.links.set(remote.peerId, link);
    this.syncLocalTracks(pc);

    pc.onicecandidate = (ev) => {
      this.callbacks.sendIce(remote.peerId, ev.candidate ? ev.candidate.toJSON() : null);
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      this.callbacks.onRemoteStream(remote.peerId, stream);
      this.applyChannelAudio();
    };

    pc.onconnectionstatechange = () => {
      void this.refreshBadges();
      if (pc.connectionState === "failed") {
        void this.restartIce(remote.peerId);
      }
    };

    pc.oniceconnectionstatechange = () => {
      void this.refreshBadges();
      if (pc.iceConnectionState === "disconnected") {
        if (link.iceRestartTimer) clearTimeout(link.iceRestartTimer);
        link.iceRestartTimer = setTimeout(() => {
          void this.restartIce(remote.peerId);
        }, 2500);
      }
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        if (link.iceRestartTimer) {
          clearTimeout(link.iceRestartTimer);
          link.iceRestartTimer = null;
        }
      }
    };

    if (shouldCreateOffer(this.self.peerId, remote.peerId, this.hostPeerId)) {
      await this.makeOffer(remote.peerId);
    }
  }

  private syncLocalTracks(pc: RTCPeerConnection): void {
    const audioTrack =
      this.outboundOverride || this.localStream?.getAudioTracks()[0];
    if (!audioTrack || !this.localStream) return;
    const sender = pc.getSenders().find((s) => s.track?.kind === "audio");
    if (sender) {
      void sender.replaceTrack(audioTrack);
    } else {
      pc.addTrack(audioTrack, this.localStream);
    }
    this.syncAllSenderEnabled();
  }

  private async makeOffer(peerId: string): Promise<void> {
    const link = this.links.get(peerId);
    if (!link || this.destroyed) return;
    try {
      link.makingOffer = true;
      const offer = await link.pc.createOffer({ offerToReceiveAudio: true });
      await link.pc.setLocalDescription(offer);
      if (link.pc.localDescription) {
        this.callbacks.sendOffer(peerId, link.pc.localDescription.sdp);
      }
    } catch (err) {
      console.warn("[mesh] offer failed", peerId, err);
    } finally {
      link.makingOffer = false;
    }
  }

  async handleOffer(fromPeerId: string, sdp: string): Promise<void> {
    if (!this.self) return;
    let link = this.links.get(fromPeerId);
    if (!link) {
      const remote = this.participants.get(fromPeerId) || {
        peerId: fromPeerId,
        socketId: "",
        nickname: fromPeerId.slice(0, 6),
        phone: "",
        role: "crew" as const,
        channel: "ALL" as const,
        muted: false,
        tally: "none" as const,
        joinedAt: new Date().toISOString(),
        isHost: false,
        transmitTarget: "all" as const,
        transmitScope: "members" as const,
        transmitPeerIds: [],
        transmitTeamSlots: [],
        crossAllowPeerIds: [],
        transmitCustomized: false,
        voiceAccess: "voice" as const,
        branchPath: "",
        parentPeerId: null,
      };
      await this.ensurePeer(remote);
      link = this.links.get(fromPeerId);
    }
    if (!link) return;

    const offerCollision =
      link.makingOffer || link.pc.signalingState !== "stable";
    link.ignoreOffer = !link.polite && offerCollision;
    if (link.ignoreOffer) return;

    await link.pc.setRemoteDescription({ type: "offer", sdp });
    const answer = await link.pc.createAnswer();
    await link.pc.setLocalDescription(answer);
    if (link.pc.localDescription) {
      this.callbacks.sendAnswer(fromPeerId, link.pc.localDescription.sdp);
    }
  }

  async handleAnswer(fromPeerId: string, sdp: string): Promise<void> {
    const link = this.links.get(fromPeerId);
    if (!link) return;
    if (link.pc.signalingState !== "have-local-offer") return;
    await link.pc.setRemoteDescription({ type: "answer", sdp });
  }

  async handleIce(fromPeerId: string, candidate: RTCIceCandidateInit | null): Promise<void> {
    const link = this.links.get(fromPeerId);
    if (!link) return;
    try {
      await link.pc.addIceCandidate(candidate);
    } catch (err) {
      if (!link.ignoreOffer) console.warn("[mesh] ice error", err);
    }
  }

  async restartIce(peerId: string): Promise<void> {
    const link = this.links.get(peerId);
    if (!link || !this.self) return;
    this.callbacks.onBadge(peerId, "reconnecting");
    if (!shouldCreateOffer(this.self.peerId, peerId, this.hostPeerId)) return;
    try {
      const offer = await link.pc.createOffer({ iceRestart: true });
      await link.pc.setLocalDescription(offer);
      if (link.pc.localDescription) {
        this.callbacks.sendOffer(peerId, link.pc.localDescription.sdp);
      }
    } catch (err) {
      console.warn("[mesh] ice restart failed", err);
    }
  }

  removePeer(peerId: string): void {
    const link = this.links.get(peerId);
    if (!link) return;
    if (link.iceRestartTimer) clearTimeout(link.iceRestartTimer);
    link.pc.close();
    this.links.delete(peerId);
    this.callbacks.onRemoteStreamGone(peerId);
    void this.refreshBadges();
  }

  syncPeers(participants: RoomParticipant[]): void {
    if (!this.self) return;
    this.setParticipants(participants);
    const ids = new Set(
      participants.filter((p) => p.peerId !== this.self!.peerId).map((p) => p.peerId),
    );
    for (const id of this.links.keys()) {
      if (!ids.has(id)) this.removePeer(id);
    }
    for (const p of participants) {
      if (p.peerId !== this.self.peerId) {
        void this.ensurePeer(p);
      }
    }
  }

  private applyChannelAudio(): void {
    /* 원격 오디오 엘리먼트 음소거는 UI 쪽에서 participants·allCall을 보고 적용 */
  }

  setRoleTreeEnabled(on: boolean): void {
    this.roleTreeEnabled = on;
  }

  canHear(remotePeerId: string): boolean {
    if (!this.self) return false;
    const remote = this.participants.get(remotePeerId);
    if (!remote) return false;
    return shouldHearPeer(
      this.self,
      remote,
      this.allCallActive,
      this.roleTreeEnabled,
    );
  }

  private async refreshBadges(): Promise<void> {
    if (this.destroyed) return;
    let worst: ConnectionBadge = "local";
    let any = false;
    for (const [peerId, link] of this.links) {
      any = true;
      const badge = await detectBadge(link.pc);
      this.callbacks.onBadge(peerId, badge);
      if (badge === "reconnecting") worst = "reconnecting";
      else if (badge === "relay" && worst !== "reconnecting") worst = "relay";
    }
    this.callbacks.onOverallBadge(any ? worst : "local");
  }

  destroy(): void {
    this.destroyed = true;
    if (this.badgePoll) clearInterval(this.badgePoll);
    for (const peerId of [...this.links.keys()]) {
      this.removePeer(peerId);
    }
  }
}
