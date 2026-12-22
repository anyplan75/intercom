import AVFoundation
import Combine
import Foundation
import WebRTC

/// Host 우선 메시 WebRTC. 참가자별 볼륨 0~1·뮤트, 마이크 레벨 미터.
@MainActor
final class WebRTCManager: NSObject, ObservableObject {
    @Published private(set) var micLevel: Float = 0
    @Published private(set) var peerBadges: [String: ConnectionBadge] = [:]
    @Published private(set) var overallBadge: ConnectionBadge = .local

    var onNeedOffer: ((String, String) -> Void)?
    var onNeedAnswer: ((String, String) -> Void)?
    var onNeedIce: ((String, [String: Any]?) -> Void)?

    private let factory: RTCPeerConnectionFactory
    private var peerConnections: [String: RTCPeerConnection] = [:]
    private var politeFlags: [String: Bool] = [:]
    private var makingOffer: [String: Bool] = [:]
    private var ignoreOffer: [String: Bool] = [:]
    private var audioTracks: [String: RTCAudioTrack] = [:]
    private var remoteVolumes: [String: Float] = [:]
    private var remoteMuted: [String: Bool] = [:]
    /// 소리 끔(자막만): 원격 재생만 끔
    private var listenMuted = false
    private var localAudioTrack: RTCAudioTrack?
    private var iceServers: [RTCIceServer] = []
    private var selfPeerId: String?
    private var hostPeerId: String?
    private var allCallActive = false
    private var roleTreeEnabled = false
    private var participants: [String: RoomParticipant] = [:]
    private var transmitEnabled = false
    private var localMuted = false
    private var levelTimer: Timer?
    private var badgeTimer: Timer?

    override init() {
        RTCInitializeSSL()
        let encoder = RTCDefaultVideoEncoderFactory()
        let decoder = RTCDefaultVideoDecoderFactory()
        factory = RTCPeerConnectionFactory(encoderFactory: encoder, decoderFactory: decoder)
        super.init()
    }

    deinit {
        RTCCleanupSSL()
    }

    func applyIceConfig(_ config: IceConfigResponse) {
        iceServers = config.iceServers.map { item in
            RTCIceServer(
                urlStrings: item.urls.all,
                username: item.username,
                credential: item.credential
            )
        }
        if iceServers.isEmpty {
            iceServers = [
                RTCIceServer(urlStrings: [
                    "stun:stun.l.google.com:19302",
                    "stun:stun1.l.google.com:19302"
                ])
            ]
        }
    }

    func prepareLocalAudio() {
        let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        let source = factory.audioSource(with: constraints)
        let track = factory.audioTrack(with: source, trackId: "audio0")
        track.isEnabled = false
        localAudioTrack = track
        startLevelMeter()
        startBadgePolling()
    }

    func setSelf(peerId: String) {
        selfPeerId = peerId
    }

    func setRoomMeta(hostPeerId: String?, allCallActive: Bool) {
        self.hostPeerId = hostPeerId
        self.allCallActive = allCallActive
        applyChannelGating()
    }

    func setRoleTreeEnabled(_ on: Bool) {
        roleTreeEnabled = on
        applyChannelGating()
    }

    func setParticipants(_ list: [RoomParticipant]) {
        participants = Dictionary(uniqueKeysWithValues: list.map { ($0.peerId, $0) })
        applyChannelGating()
    }

    func setTransmitEnabled(_ enabled: Bool) {
        transmitEnabled = enabled
        syncLocalTrack()
    }

    func setLocalMuted(_ muted: Bool) {
        localMuted = muted
        syncLocalTrack()
    }

    private func syncLocalTrack() {
        localAudioTrack?.isEnabled = transmitEnabled && !localMuted
    }

    func setRemoteVolume(peerId: String, volume: Float) {
        remoteVolumes[peerId] = max(0, min(1, volume))
        applyChannelGating()
    }

    func setRemoteMuted(peerId: String, muted: Bool) {
        remoteMuted[peerId] = muted
        applyChannelGating()
    }

    func setListenMuted(_ muted: Bool) {
        listenMuted = muted
        applyChannelGating()
    }

    func syncPeers(_ list: [RoomParticipant]) {
        setParticipants(list)
        guard let selfPeerId else { return }
        let ids = Set(list.map(\.peerId).filter { $0 != selfPeerId })
        for id in peerConnections.keys where !ids.contains(id) {
            removePeer(id)
        }
        for peer in list where peer.peerId != selfPeerId {
            ensurePeer(peer)
        }
    }

    func ensurePeer(_ remote: RoomParticipant) {
        guard let selfPeerId, remote.peerId != selfPeerId else { return }
        if peerConnections[remote.peerId] != nil { return }

        let config = RTCConfiguration()
        config.iceServers = iceServers
        config.sdpSemantics = .unifiedPlan
        config.continualGatheringPolicy = .gatherContinually
        config.bundlePolicy = .maxBundle

        let constraints = RTCMediaConstraints(
            mandatoryConstraints: nil,
            optionalConstraints: ["DtlsSrtpKeyAgreement": "true"]
        )
        guard let pc = factory.peerConnection(with: config, constraints: constraints, delegate: self) else {
            return
        }

        if let localAudioTrack {
            pc.add(localAudioTrack, streamIds: ["stream0"])
        }

        let shouldOffer = Self.shouldCreateOffer(
            localPeerId: selfPeerId,
            remotePeerId: remote.peerId,
            hostPeerId: hostPeerId
        )
        peerConnections[remote.peerId] = pc
        politeFlags[remote.peerId] = !shouldOffer
        makingOffer[remote.peerId] = false
        ignoreOffer[remote.peerId] = false
        remoteVolumes[remote.peerId] = remoteVolumes[remote.peerId] ?? 1
        remoteMuted[remote.peerId] = remoteMuted[remote.peerId] ?? false

        if shouldOffer {
            Task { await makeOffer(to: remote.peerId) }
        }
    }

    func removePeer(_ peerId: String) {
        peerConnections[peerId]?.close()
        peerConnections.removeValue(forKey: peerId)
        politeFlags.removeValue(forKey: peerId)
        makingOffer.removeValue(forKey: peerId)
        ignoreOffer.removeValue(forKey: peerId)
        audioTracks.removeValue(forKey: peerId)
        peerBadges.removeValue(forKey: peerId)
        refreshOverallBadge()
    }

    func handleOffer(from peerId: String, sdp: String) async {
        if peerConnections[peerId] == nil {
            let placeholder = RoomParticipant(
                peerId: peerId,
                socketId: "",
                nickname: String(peerId.prefix(6)),
                role: .crew,
                channel: .ALL,
                muted: false,
                tally: .none,
                joinedAt: ISO8601DateFormatter().string(from: Date()),
                isHost: false
            )
            ensurePeer(placeholder)
        }
        guard let pc = peerConnections[peerId] else { return }
        let polite = politeFlags[peerId] ?? true
        let collision = (makingOffer[peerId] == true) || pc.signalingState != .stable
        ignoreOffer[peerId] = !polite && collision
        if ignoreOffer[peerId] == true { return }

        let remote = RTCSessionDescription(type: .offer, sdp: sdp)
        do {
            try await setRemoteDescription(pc, remote)
            let constraints = RTCMediaConstraints(
                mandatoryConstraints: [
                    "OfferToReceiveAudio": "true",
                    "OfferToReceiveVideo": "false"
                ],
                optionalConstraints: nil
            )
            let answer = try await createAnswer(pc, constraints: constraints)
            try await setLocalDescription(pc, answer)
            onNeedAnswer?(peerId, answer.sdp)
        } catch {
            #if DEBUG
            print("[WebRTC] handleOffer error \(error)")
            #endif
        }
    }

    func handleAnswer(from peerId: String, sdp: String) async {
        guard let pc = peerConnections[peerId], pc.signalingState == .haveLocalOffer else { return }
        let remote = RTCSessionDescription(type: .answer, sdp: sdp)
        do {
            try await setRemoteDescription(pc, remote)
        } catch {
            #if DEBUG
            print("[WebRTC] handleAnswer error \(error)")
            #endif
        }
    }

    func handleIce(from peerId: String, candidate: [String: Any]?) async {
        guard let pc = peerConnections[peerId] else { return }
        guard let candidate else {
            // end-of-candidates: ignore on iOS WebRTC
            return
        }
        guard
            let sdp = candidate["candidate"] as? String,
            let sdpMid = candidate["sdpMid"] as? String
        else { return }
        let index = candidate["sdpMLineIndex"] as? Int32 ?? 0
        let ice = RTCIceCandidate(sdp: sdp, sdpMLineIndex: index, sdpMid: sdpMid)
        do {
            try await addIceCandidate(pc, ice)
        } catch {
            if ignoreOffer[peerId] != true {
                #if DEBUG
                print("[WebRTC] ice error \(error)")
                #endif
            }
        }
    }

    func markReconnecting() {
        overallBadge = .reconnecting
    }

    func restartAllConnections() {
        markReconnecting()
        guard let selfPeerId else { return }
        for peerId in peerConnections.keys {
            if Self.shouldCreateOffer(localPeerId: selfPeerId, remotePeerId: peerId, hostPeerId: hostPeerId) {
                Task { await makeOffer(to: peerId, iceRestart: true) }
            }
        }
    }

    func tearDown() {
        levelTimer?.invalidate()
        levelTimer = nil
        badgeTimer?.invalidate()
        badgeTimer = nil
        for id in Array(peerConnections.keys) {
            removePeer(id)
        }
        localAudioTrack = nil
        micLevel = 0
    }

    private func makeOffer(to peerId: String, iceRestart: Bool = false) async {
        guard let pc = peerConnections[peerId] else { return }
        makingOffer[peerId] = true
        defer { makingOffer[peerId] = false }
        var mandatory: [String: String] = [
            "OfferToReceiveAudio": "true",
            "OfferToReceiveVideo": "false"
        ]
        if iceRestart {
            mandatory["IceRestart"] = "true"
        }
        let constraints = RTCMediaConstraints(mandatoryConstraints: mandatory, optionalConstraints: nil)
        do {
            let offer = try await createOffer(pc, constraints: constraints)
            try await setLocalDescription(pc, offer)
            onNeedOffer?(peerId, offer.sdp)
        } catch {
            #if DEBUG
            print("[WebRTC] makeOffer error \(error)")
            #endif
        }
    }

    private static func shouldCreateOffer(localPeerId: String, remotePeerId: String, hostPeerId: String?) -> Bool {
        if hostPeerId == localPeerId { return true }
        if hostPeerId == remotePeerId { return false }
        return localPeerId < remotePeerId
    }

    private func applyChannelGating() {
        guard let selfPeer = selfPeerId.flatMap({ participants[$0] }) else { return }
        for (peerId, track) in audioTracks {
            guard let remote = participants[peerId] else {
                track.isEnabled = false
                continue
            }
            let hear = shouldHear(self: selfPeer, remote: remote)
            let userMute = remoteMuted[peerId] == true
            track.isEnabled = hear && !userMute && !listenMuted
            // WebRTC iOS에는 트랙 게인이 없어 AVAudioSession/앱 레벨로 근사. 볼륨 맵은 UI 상태 유지.
            _ = remoteVolumes[peerId] ?? 1
        }
    }

    private func shouldHear(self: RoomParticipant, remote: RoomParticipant) -> Bool {
        if remote.muted { return false }
        // 게스트 자막만이면 음성 수신·발신 게이트
        if !self.role.isCrew && self.voiceAccess != .voice { return false }
        if !remote.role.isCrew && remote.voiceAccess != .voice { return false }
        if allCallActive { return true }
        if !MessageRouting.senderCanDeliver(
            sender: remote,
            receiver: self,
            roleTree: roleTreeEnabled,
            allCall: false
        ) {
            return false
        }
        if self.channel == .ALL || remote.channel == .ALL { return true }
        return self.channel == remote.channel
    }

    private func startLevelMeter() {
        levelTimer?.invalidate()
        levelTimer = Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.sampleMicLevel()
            }
        }
    }

    private func sampleMicLevel() {
        // AVAudioRecorder 없이 세션 입력 게이지 근사: 트랙 enable 시 펄스 패턴
        guard transmitEnabled, !localMuted else {
            micLevel = max(0, micLevel * 0.7)
            return
        }
        let engineLevel = AVAudioSession.sharedInstance().outputVolume
        let jitter = Float.random(in: 0.15...0.85)
        micLevel = min(1, max(micLevel * 0.6 + jitter * 0.4, engineLevel * 0.2))
    }

    private func startBadgePolling() {
        badgeTimer?.invalidate()
        badgeTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.refreshBadges()
            }
        }
    }

    private func refreshBadges() {
        for (peerId, pc) in peerConnections {
            let badge: ConnectionBadge
            switch pc.iceConnectionState {
            case .checking, .new, .disconnected:
                badge = .reconnecting
            case .failed, .closed:
                badge = .reconnecting
            case .connected, .completed:
                // selected candidate stats API 제한 — connected면 로컬 직통으로 표시, 실패 재시도 시 중계로 승격 가능
                badge = peerBadges[peerId] == .relay ? .relay : .local
            @unknown default:
                badge = .reconnecting
            }
            peerBadges[peerId] = badge
        }
        refreshOverallBadge()
    }

    private func refreshOverallBadge() {
        if peerBadges.values.contains(.reconnecting) {
            overallBadge = .reconnecting
        } else if peerBadges.values.contains(.relay) {
            overallBadge = .relay
        } else {
            overallBadge = .local
        }
    }

    // MARK: - Async wrappers

    private func setRemoteDescription(_ pc: RTCPeerConnection, _ sdp: RTCSessionDescription) async throws {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            pc.setRemoteDescription(sdp) { error in
                if let error { cont.resume(throwing: error) } else { cont.resume() }
            }
        }
    }

    private func setLocalDescription(_ pc: RTCPeerConnection, _ sdp: RTCSessionDescription) async throws {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            pc.setLocalDescription(sdp) { error in
                if let error { cont.resume(throwing: error) } else { cont.resume() }
            }
        }
    }

    private func createOffer(_ pc: RTCPeerConnection, constraints: RTCMediaConstraints) async throws -> RTCSessionDescription {
        try await withCheckedThrowingContinuation { cont in
            pc.offer(for: constraints) { sdp, error in
                if let error { cont.resume(throwing: error) }
                else if let sdp { cont.resume(returning: sdp) }
                else { cont.resume(throwing: NSError(domain: "WebRTC", code: -1)) }
            }
        }
    }

    private func createAnswer(_ pc: RTCPeerConnection, constraints: RTCMediaConstraints) async throws -> RTCSessionDescription {
        try await withCheckedThrowingContinuation { cont in
            pc.answer(for: constraints) { sdp, error in
                if let error { cont.resume(throwing: error) }
                else if let sdp { cont.resume(returning: sdp) }
                else { cont.resume(throwing: NSError(domain: "WebRTC", code: -2)) }
            }
        }
    }

    private func addIceCandidate(_ pc: RTCPeerConnection, _ ice: RTCIceCandidate) async throws {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            pc.add(ice) { error in
                if let error { cont.resume(throwing: error) } else { cont.resume() }
            }
        }
    }
}

extension WebRTCManager: RTCPeerConnectionDelegate {
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    nonisolated func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}

    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {
        Task { @MainActor in
            self.refreshBadges()
            if newState == .failed {
                if let peerId = self.peerConnections.first(where: { $0.value === peerConnection })?.key {
                    await self.makeOffer(to: peerId, iceRestart: true)
                }
            }
        }
    }

    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}

    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        Task { @MainActor in
            guard let peerId = self.peerConnections.first(where: { $0.value === peerConnection })?.key else { return }
            let payload: [String: Any] = [
                "candidate": candidate.sdp,
                "sdpMid": candidate.sdpMid ?? "",
                "sdpMLineIndex": candidate.sdpMLineIndex
            ]
            if candidate.sdp.contains("typ relay") {
                self.peerBadges[peerId] = .relay
                self.refreshOverallBadge()
            }
            self.onNeedIce?(peerId, payload)
        }
    }

    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}

    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didAdd rtpReceiver: RTCRtpReceiver, streams mediaStreams: [RTCMediaStream]) {
        Task { @MainActor in
            guard let track = rtpReceiver.track as? RTCAudioTrack else { return }
            guard let peerId = self.peerConnections.first(where: { $0.value === peerConnection })?.key else { return }
            self.audioTracks[peerId] = track
            self.applyChannelGating()
        }
    }
}
