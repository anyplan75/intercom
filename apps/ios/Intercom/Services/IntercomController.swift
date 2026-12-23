import AudioToolbox
import AVFoundation
import Combine
import Foundation
import UIKit

@MainActor
final class IntercomController: ObservableObject {
    @Published var joined = false
    @Published var joining = false
    @Published var errorMessage: String?
    @Published var selfPeer: RoomParticipant?
    @Published var room: RoomState?
    @Published var captions: [CaptionLine] = []
    @Published var interimCaption: String = ""
    @Published var captionSize: CaptionSize = .lg
    @Published var pttHeld = false
    @Published var handsFree = false
    @Published var muted = false
    /// 소리 끔(자막만): 원격 재생만 끔 — 자막·상용구·송신 유지
    @Published var listenMuted = false
    @Published var volumes: [String: Float] = [:]
    @Published var remoteMuted: [String: Bool] = [:]
    @Published var callFlashPeerId: String?
    @Published var textCaptionDraft: String = ""
    /// QR·문자용 초대 비밀번호 (UI에 서버 주소는 안 넣음)
    @Published var inviteSecret: String = ""
    @Published var isHostSession = false
    @Published var pendingInviteSecret: String?
    /// 같은 비밀번호 방이 여러 개일 때 고를 목록
    @Published var overlapRoomIds: [String] = []
    /// 총괄 연결 온오프. 기본은 모두 켜짐
    @Published var connections: ConnectionFlags = .allOn
    @Published var connectionsBusy = false

    let audio = AudioSessionManager.shared
    let webrtc = WebRTCManager()
    let speech = SpeechRecognizerManager()
    let signaling = SignalingClient()

    private var joinValues: JoinFormValues?
    private var pathTokenCancellable: AnyCancellable?
    private var joinToken: String?
    /// 송신 종료 직후 늦게 도착하는 확정 자막을 받기 위한 유예
    private var speechCommitGraceUntil: Date?
    private var lastCommittedSpeech: String = ""
    private var pendingSpeech: String = ""

    var peerId: String {
        PeerIdStore.loadOrCreate()
    }

    init() {
        wireCallbacks()
        pathTokenCancellable = audio.$pathUpdateToken
            .dropFirst()
            .sink { [weak self] _ in
                self?.handlePathChange()
            }
    }

    private func wireCallbacks() {
        webrtc.onNeedOffer = { [weak self] peerId, sdp in
            self?.signaling.sendOffer(to: peerId, sdp: sdp)
        }
        webrtc.onNeedAnswer = { [weak self] peerId, sdp in
            self?.signaling.sendAnswer(to: peerId, sdp: sdp)
        }
        webrtc.onNeedIce = { [weak self] peerId, candidate in
            self?.signaling.sendIce(to: peerId, candidate: candidate)
        }

        speech.onInterim = { [weak self] text in
            guard let self else { return }
            // 송신 중만 — 스피커→마이크 루프백이 타인 말을 내 자막으로 올리지 않게
            guard self.canAcceptSpeech else { return }
            self.pendingSpeech = text
            self.interimCaption = text
            self.signaling.sendCaption(text: text, interim: true)
        }
        speech.onFinal = { [weak self] text in
            guard let self else { return }
            self.commitLocalSpeech(text, allowGrace: true)
        }

        signaling.onRoomState = { [weak self] state in
            self?.applyRoom(state)
        }
        signaling.onConnections = { [weak self] flags in
            self?.connections = flags
        }
        signaling.onPeerJoined = { [weak self] _, state in
            self?.applyRoom(state)
        }
        signaling.onPeerLeft = { [weak self] peerId, state in
            self?.webrtc.removePeer(peerId)
            self?.applyRoom(state)
        }
        signaling.onPeerUpdated = { [weak self] peer in
            guard let self else { return }
            guard var room = self.room else { return }
            if let idx = room.participants.firstIndex(where: { $0.peerId == peer.peerId }) {
                room.participants[idx] = peer
            }
            self.room = room
            if peer.peerId == self.selfPeer?.peerId {
                self.selfPeer = peer
            }
            self.webrtc.setParticipants(room.participants)
        }
        signaling.onHostChanged = { [weak self] _, state in
            self?.applyRoom(state)
        }
        signaling.onAllCallStarted = { [weak self] state in
            self?.applyRoom(state)
            self?.playBeep(frequency: 990)
        }
        signaling.onAllCallStopped = { [weak self] state in
            self?.applyRoom(state)
        }
        signaling.onCaption = { [weak self] line in
            guard let self else { return }
            // 내 자막은 로컬 STT/텍스트에서 이미 표시 — 서버 에코 중복 방지
            if line.fromPeerId == self.selfPeer?.peerId {
                if !line.interim { self.interimCaption = "" }
                return
            }
            if line.interim {
                self.captions.removeAll { $0.interim && $0.fromPeerId == line.fromPeerId }
                self.captions.append(line)
            } else {
                self.pushFinalCaption(line)
            }
        }
        signaling.onMacro = { [weak self] fromPeerId, nickname, label in
            guard let self else { return }
            if fromPeerId == self.selfPeer?.peerId { return }
            self.playBeep(frequency: 660)
            self.pushFinalCaption(
                CaptionLine(
                    id: "\(Date().timeIntervalSince1970)-macro",
                    fromPeerId: fromPeerId,
                    nickname: nickname,
                    role: self.room?.participants.first(where: { $0.peerId == fromPeerId })?.role ?? .crew,
                    text: "[\(label)]",
                    interim: false,
                    at: ISO8601DateFormatter().string(from: Date())
                )
            )
        }
        signaling.onCallPing = { [weak self] fromPeerId, _ in
            self?.flashCall(fromPeerId)
        }
        signaling.onOffer = { [weak self] from, sdp in
            Task { await self?.webrtc.handleOffer(from: from, sdp: sdp) }
        }
        signaling.onAnswer = { [weak self] from, sdp in
            Task { await self?.webrtc.handleAnswer(from: from, sdp: sdp) }
        }
        signaling.onIce = { [weak self] from, candidate in
            Task { await self?.webrtc.handleIce(from: from, candidate: candidate) }
        }
        signaling.onReconnect = { [weak self] in
            Task { await self?.rejoinAfterReconnect() }
        }
    }

    func join(_ values: JoinFormValues) async {
        joining = true
        errorMessage = nil
        overlapRoomIds = []
        joinValues = values
        do {
            try audio.configureForIntercom()
            await speech.requestAuthorization()

            var working = try preparedLogin(values)
            var loginToken = ""
            if working.entryMode != .host {
                let login = try await loginAccount(
                    serverURL: working.serverURL,
                    name: working.nickname,
                    phone: working.phone,
                    password: working.password
                )
                working.nickname = login.name
                loginToken = login.token
            }
            let minted = try await mintJoinToken(working)
            let roomId = minted.roomId
            working.roomId = roomId
            working.inviteSecret = minted.inviteSecret
            if working.entryMode == .host {
                let login = try await loginAccount(
                    serverURL: working.serverURL,
                    name: working.nickname,
                    phone: working.phone,
                    password: working.password
                )
                working.nickname = login.name
                loginToken = login.token
            } else if !minted.loginToken.isEmpty {
                loginToken = minted.loginToken
            }
            working.loginToken = loginToken
            joinValues = working
            inviteSecret = minted.inviteSecret
            isHostSession = working.entryMode == .host
            if working.entryMode == .host {
                HostInviteStore.save(minted.inviteSecret)
            }
            let token = minted.token
            joinToken = token
            let ice = try await fetchIceConfig(
                serverURL: working.serverURL,
                userId: peerId,
                joinToken: token,
                roomId: roomId
            )
            webrtc.applyIceConfig(ice)
            webrtc.prepareLocalAudio()
            webrtc.setSelf(peerId: peerId)

            signaling.connect(serverURL: working.serverURL)
            try await waitUntilConnected(timeout: 12)

            let (selfPeer, room) = try await signaling.join(
                roomId: roomId,
                nickname: working.nickname.trimmingCharacters(in: .whitespacesAndNewlines),
                role: working.role,
                channel: working.channel,
                peerId: peerId,
                joinToken: token,
                loginToken: loginToken
            )
            self.selfPeer = selfPeer
            applyRoom(room)
            if selfPeer.role == .lead {
                await refreshConnections()
            }
            syncTransmit() // 송신 중일 때만 STT 시작
            joined = true
        } catch let overlap as InviteOverlapError {
            overlapRoomIds = overlap.rooms
            errorMessage = overlap.message
            leave()
        } catch {
            errorMessage = error.localizedDescription
            leave()
        }
        joining = false
    }

    func leave() {
        speech.stop()
        signaling.leave()
        signaling.disconnect()
        webrtc.tearDown()
        audio.tearDown()
        joined = false
        isHostSession = false
        inviteSecret = ""
        selfPeer = nil
        room = nil
        captions = []
        interimCaption = ""
        pttHeld = false
        handsFree = false
        muted = false
        connections = .allOn
        connectionsBusy = false
    }

    func setConnection(_ keyPath: WritableKeyPath<ConnectionFlags, Bool>, on: Bool) {
        guard selfPeer?.role == .lead else { return }
        guard let values = joinValues, let token = joinToken, let roomId = room?.roomId else { return }
        connectionsBusy = true
        Task {
            defer { connectionsBusy = false }
            do {
                connections = try await postConnections(
                    serverURL: values.serverURL,
                    joinToken: token,
                    roomId: roomId,
                    flags: {
                        var next = connections
                        next[keyPath: keyPath] = on
                        return next
                    }()
                )
            } catch {
                errorMessage = error.localizedDescription
            }
        }
    }

    func setChannel(_ channel: ChannelId) {
        signaling.setChannel(channel)
        if var selfPeer {
            selfPeer.channel = channel
            self.selfPeer = selfPeer
            webrtc.setSelf(peerId: selfPeer.peerId)
        }
        // 청취 게이트가 이전 채널에 머물지 않게 참가자 목록도 바로 맞춤
        if var room, let selfPeer {
            if let idx = room.participants.firstIndex(where: { $0.peerId == selfPeer.peerId }) {
                room.participants[idx] = selfPeer
            }
            self.room = room
            webrtc.setParticipants(room.participants)
        }
    }

    func setTally(targetPeerId: String, tally: TallyState) {
        signaling.setTally(targetPeerId: targetPeerId, tally: tally)
    }

    func startAllCall() { signaling.startAllCall() }
    func stopAllCall() { signaling.stopAllCall() }

    func setHandsFree(_ on: Bool) {
        handsFree = on
        syncTransmit()
    }

    func setMuted(_ on: Bool) {
        muted = on
        signaling.setMuted(on)
        syncTransmit()
    }

    func setListenMuted(_ on: Bool) {
        listenMuted = on
        webrtc.setListenMuted(on)
    }

    func setPttHeld(_ held: Bool) {
        pttHeld = held
        syncTransmit()
    }

    func setVolume(peerId: String, volume: Float) {
        volumes[peerId] = max(0, min(1, volume))
        webrtc.setRemoteVolume(peerId: peerId, volume: volumes[peerId] ?? 1)
    }

    func setPeerMuted(peerId: String, muted: Bool) {
        remoteMuted[peerId] = muted
        webrtc.setRemoteMuted(peerId: peerId, muted: muted)
    }

    func callPeer(_ peerId: String) {
        signaling.callPing(to: peerId)
        playBeep(frequency: 880)
    }

    func sendMacro(_ macroId: MacroId) {
        signaling.sendMacro(macroId)
        playBeep(frequency: 720)
        pushFinalCaption(
            CaptionLine(
                id: "\(Date().timeIntervalSince1970)-macro-local",
                fromPeerId: selfPeer?.peerId ?? "local",
                nickname: selfPeer?.nickname ?? "나",
                role: self.selfPeer?.role ?? .crew,
                text: "[\(macroId.label)]",
                interim: false,
                at: ISO8601DateFormatter().string(from: Date())
            )
        )
    }

    func sendTextCaption() {
        let text = textCaptionDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        signaling.sendCaption(text: text, interim: false)
        pushFinalCaption(
            CaptionLine(
                id: "\(Date().timeIntervalSince1970)-text",
                fromPeerId: selfPeer?.peerId ?? "local",
                nickname: selfPeer?.nickname ?? "나",
                role: self.selfPeer?.role ?? .crew,
                text: text,
                interim: false,
                at: ISO8601DateFormatter().string(from: Date())
            )
        )
        textCaptionDraft = ""
    }

    private var isTransmitting: Bool {
        !muted && (handsFree || pttHeld)
    }

    /// 송신 중이거나, PTT를 뗀 직후 확정 결과가 도착하는 짧은 유예
    private var canAcceptSpeech: Bool {
        if isTransmitting { return true }
        if let until = speechCommitGraceUntil, Date() < until { return true }
        return false
    }

    private func commitLocalSpeech(_ text: String, allowGrace: Bool) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            interimCaption = ""
            pendingSpeech = ""
            return
        }
        if !isTransmitting {
            let inGrace = allowGrace && (speechCommitGraceUntil.map { Date() < $0 } ?? false)
            if !inGrace {
                interimCaption = ""
                pendingSpeech = ""
                return
            }
        }
        if trimmed == lastCommittedSpeech {
            interimCaption = ""
            pendingSpeech = ""
            return
        }
        lastCommittedSpeech = trimmed
        pendingSpeech = ""
        interimCaption = ""
        signaling.sendCaption(text: trimmed, interim: false)
        pushFinalCaption(
            CaptionLine(
                id: "\(Date().timeIntervalSince1970)-local",
                fromPeerId: selfPeer?.peerId ?? "local",
                nickname: selfPeer?.nickname ?? "나",
                role: selfPeer?.role ?? .crew,
                text: trimmed,
                interim: false,
                at: ISO8601DateFormatter().string(from: Date())
            )
        )
    }

    private func syncTransmit() {
        let live = isTransmitting
        webrtc.setTransmitEnabled(live)
        webrtc.setLocalMuted(muted)
        // 송신 중만 STT — 루프백으로 타인 말이 내 자막이 되지 않게
        if speech.requiresTextFallback { return }
        if live {
            speechCommitGraceUntil = nil
            lastCommittedSpeech = ""
            speech.start()
        } else {
            // 맥은 파일 인식 확정이 1초보다 늦게 올 수 있다.
            speechCommitGraceUntil = Date().addingTimeInterval(4.0)
            let leftover = pendingSpeech.isEmpty ? speech.interimText : pendingSpeech
            speech.stop()
            if !leftover.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                commitLocalSpeech(leftover, allowGrace: true)
            } else {
                interimCaption = ""
            }
        }
    }

    private func applyRoom(_ state: RoomState) {
        room = state
        if let flags = state.connections {
            connections = flags
        }
        if let me = state.participants.first(where: { $0.peerId == peerId }) {
            selfPeer = me
        }
        webrtc.setRoomMeta(hostPeerId: state.hostPeerId, allCallActive: state.allCallActive)
        webrtc.syncPeers(state.participants)
    }

    private func pushFinalCaption(_ line: CaptionLine) {
        captions.removeAll { $0.interim && $0.fromPeerId == line.fromPeerId }
        var finals = captions.filter { !$0.interim }
        finals.append(CaptionLine(
            id: line.id,
            fromPeerId: line.fromPeerId,
            nickname: line.nickname,
            role: self.selfPeer?.role ?? .crew,
            text: line.text,
            interim: false,
            at: line.at
        ))
        if finals.count > 30 {
            finals = Array(finals.suffix(30))
        }
        let interims = captions.filter(\.interim)
        captions = finals + interims
    }

    private func flashCall(_ peerId: String) {
        callFlashPeerId = peerId
        playBeep(frequency: 1200)
        let generator = UIImpactFeedbackGenerator(style: .heavy)
        generator.prepare()
        generator.impactOccurred()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            generator.impactOccurred()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
            if self?.callFlashPeerId == peerId {
                self?.callFlashPeerId = nil
            }
        }
    }

    private func handlePathChange() {
        guard joined else { return }
        webrtc.markReconnecting()
        webrtc.restartAllConnections()
        Task { await rejoinAfterReconnect() }
    }

    private func rejoinAfterReconnect() async {
        guard let values = joinValues else { return }
        do {
            var working = try preparedLogin(values)
            var loginToken = working.loginToken
            if working.entryMode != .host {
                let login = try await loginAccount(
                    serverURL: working.serverURL,
                    name: working.nickname,
                    phone: working.phone,
                    password: working.password
                )
                working.nickname = login.name
                loginToken = login.token
            }
            let minted = try await mintJoinToken(working)
            let roomId = minted.roomId
            working.roomId = roomId
            working.inviteSecret = minted.inviteSecret
            if working.entryMode == .host {
                let login = try await loginAccount(
                    serverURL: working.serverURL,
                    name: working.nickname,
                    phone: working.phone,
                    password: working.password
                )
                working.nickname = login.name
                loginToken = login.token
            } else if !minted.loginToken.isEmpty {
                loginToken = minted.loginToken
            }
            working.loginToken = loginToken
            joinValues = working
            let token = minted.token
            joinToken = token
            if !signaling.isConnected {
                signaling.connect(serverURL: working.serverURL)
                try await waitUntilConnected(timeout: 12)
            }
            let channel = selfPeer?.channel ?? working.channel
            let (selfPeer, room) = try await signaling.join(
                roomId: roomId,
                nickname: working.nickname,
                role: working.role,
                channel: channel,
                peerId: peerId,
                joinToken: token,
                loginToken: loginToken
            )
            self.selfPeer = selfPeer
            applyRoom(room)
            webrtc.restartAllConnections()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func waitUntilConnected(timeout: TimeInterval) async throws {
        let start = Date()
        while !signaling.isConnected {
            if Date().timeIntervalSince(start) > timeout {
                throw SignalingError.message("서버 연결 시간 초과")
            }
            try await Task.sleep(nanoseconds: 150_000_000)
        }
    }

    private func preparedLogin(_ values: JoinFormValues) throws -> JoinFormValues {
        var next = values
        next.nickname = values.nickname.trimmingCharacters(in: .whitespacesAndNewlines)
        next.phone = values.phone.filter(\.isNumber)
        next.password = values.password.trimmingCharacters(in: .whitespacesAndNewlines)
        if next.inviteSecret.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            next.inviteSecret = next.password
        }
        if next.nickname.isEmpty || next.phone.count < 10 || next.phone.count > 11 || next.password.count < 4 {
            throw SignalingError.message("이름·전화번호·비밀번호를 입력하세요")
        }
        return next
    }

    private func loginAccount(
        serverURL: String,
        name: String,
        phone: String,
        password: String
    ) async throws -> (name: String, token: String) {
        let base = serverURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/api/login") else {
            throw SignalingError.message("로그인 URL 오류")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 12
        request.httpBody = try JSONSerialization.data(withJSONObject: [
            "name": name,
            "phone": phone,
            "password": password
        ])
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw SignalingError.message("로그인하지 못했습니다")
        }
        let decoded = try JSONDecoder().decode(LoginResponse.self, from: data)
        guard http.statusCode == 200, let token = decoded.token, !token.isEmpty else {
            throw SignalingError.message(decoded.message ?? "이름·전화번호·비밀번호를 확인하세요")
        }
        return (decoded.name ?? name, token)
    }

    private func mintJoinToken(_ values: JoinFormValues) async throws -> MintedJoin {
        let base = values.serverURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let secret = values.inviteSecret.trimmingCharacters(in: .whitespacesAndNewlines)
        let password = values.password.trimmingCharacters(in: .whitespacesAndNewlines)
        let path: String
        if values.entryMode == .host {
            path = "/api/host"
        } else {
            guard password.count >= 4 || secret.count >= 4 else {
                throw SignalingError.message("비밀번호는 4자 이상이어야 합니다")
            }
            path = "/api/join-token"
        }
        guard let url = URL(string: "\(base)\(path)") else {
            throw SignalingError.message("입장 티켓 URL 오류")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 12
        var body: [String: String] = ["source": "smartcomm"]
        if values.entryMode == .host {
            if !password.isEmpty {
                body["inviteSecret"] = password
            } else if !secret.isEmpty {
                body["inviteSecret"] = secret
            }
        } else {
            body["name"] = values.nickname
            body["phone"] = values.phone
            body["password"] = password
            if !secret.isEmpty {
                body["inviteSecret"] = secret
            }
        }
        let picked = values.roomId.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if !picked.isEmpty {
            body["roomId"] = picked
        }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw SignalingError.message("입장 티켓을 받지 못했습니다")
        }
        let decoded = try JSONDecoder().decode(JoinTokenResponse.self, from: data)
        if http.statusCode == 409, decoded.code == "invite_overlap" {
            let rooms = (decoded.rooms ?? []).compactMap { $0.roomId?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() }.filter { !$0.isEmpty }
            throw InviteOverlapError(
                message: decoded.message ?? "같은 비밀번호의 방이 여러 개입니다. 목록에서 고르세요",
                rooms: rooms
            )
        }
        guard http.statusCode == 200, let token = decoded.token, !token.isEmpty else {
            throw SignalingError.message(decoded.message ?? "이름·전화번호·비밀번호를 확인하세요")
        }
        let resolvedRoom = (decoded.roomId ?? values.roomId)
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .uppercased()
        guard !resolvedRoom.isEmpty else {
            throw SignalingError.message("방을 찾지 못했습니다")
        }
        let resolvedSecret = (decoded.inviteSecret ?? (secret.isEmpty ? password : secret))
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return MintedJoin(
            token: token,
            roomId: resolvedRoom,
            inviteSecret: resolvedSecret,
            loginToken: decoded.loginToken ?? ""
        )
    }

    private func fetchIceConfig(
        serverURL: String,
        userId: String,
        joinToken: String,
        roomId: String
    ) async throws -> IceConfigResponse {
        let base = serverURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        var comps = URLComponents(string: "\(base)/api/ice-config")
        comps?.queryItems = [
            URLQueryItem(name: "userId", value: userId),
            URLQueryItem(name: "joinToken", value: joinToken),
            URLQueryItem(name: "roomId", value: roomId),
        ]
        guard let url = comps?.url else {
            throw SignalingError.message("ICE URL 오류")
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw SignalingError.message("ICE 설정을 가져오지 못했습니다")
        }
        return try JSONDecoder().decode(IceConfigResponse.self, from: data)
    }

    private func refreshConnections() async {
        guard let values = joinValues, let token = joinToken else { return }
        let roomId = (room?.roomId ?? values.roomId).trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard !roomId.isEmpty else { return }
        do {
            connections = try await fetchConnections(serverURL: values.serverURL, joinToken: token, roomId: roomId)
        } catch {
            /* 총괄이 아니면 서버가 거절함 — 화면은 기본 켜짐 유지 */
        }
    }

    private func fetchConnections(serverURL: String, joinToken: String, roomId: String) async throws -> ConnectionFlags {
        let base = serverURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        var comps = URLComponents(string: "\(base)/api/connections")
        comps?.queryItems = [
            URLQueryItem(name: "joinToken", value: joinToken),
            URLQueryItem(name: "roomId", value: roomId),
        ]
        guard let url = comps?.url else {
            throw SignalingError.message("연결 설정 URL 오류")
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        request.setValue("Bearer \(joinToken)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw SignalingError.message("연결 설정을 가져오지 못했습니다")
        }
        let decoded = try JSONDecoder().decode(ConnectionsResponse.self, from: data)
        return decoded.connections ?? .allOn
    }

    private func postConnections(
        serverURL: String,
        joinToken: String,
        roomId: String,
        flags: ConnectionFlags
    ) async throws -> ConnectionFlags {
        let base = serverURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/api/connections") else {
            throw SignalingError.message("연결 설정 URL 오류")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(joinToken)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 12
        request.httpBody = try JSONEncoder().encode(
            ConnectionsWrite(joinToken: joinToken, roomId: roomId, connections: flags)
        )
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw SignalingError.message("연결 설정은 총괄만 바꿀 수 있습니다")
        }
        let decoded = try JSONDecoder().decode(ConnectionsResponse.self, from: data)
        return decoded.connections ?? flags
    }

    private func playBeep(frequency: Double) {
        // 짧은 시스템 사운드로 피드백 (현장용 단순 알림)
        AudioServicesPlaySystemSound(1057)
        _ = frequency
    }
}
