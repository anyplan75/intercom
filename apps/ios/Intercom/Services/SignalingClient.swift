import Combine
import Foundation
import SocketIO

/// Socket.IO 클라이언트 — 이벤트 이름은 `ClientEvents`/`ServerEvents`와 동일
@MainActor
final class SignalingClient: ObservableObject {
    @Published private(set) var isConnected: Bool = false
    @Published private(set) var lastError: String?

    private var manager: SocketManager?
    private var socket: SocketIOClient?

    var onRoomState: ((RoomState) -> Void)?
    var onPeerJoined: ((RoomParticipant, RoomState) -> Void)?
    var onPeerLeft: ((String, RoomState) -> Void)?
    var onPeerUpdated: ((RoomParticipant) -> Void)?
    var onHostChanged: ((String?, RoomState) -> Void)?
    var onAllCallStarted: ((RoomState) -> Void)?
    var onAllCallStopped: ((RoomState) -> Void)?
    var onCaption: ((CaptionLine) -> Void)?
    var onMacro: ((String, String, String) -> Void)?
    var onCallPing: ((String, String) -> Void)?
    var onOffer: ((String, String) -> Void)?
    var onAnswer: ((String, String) -> Void)?
    var onIce: ((String, [String: Any]?) -> Void)?
    var onReconnect: (() -> Void)?

    func connect(serverURL: String) {
        disconnect()
        guard let url = URL(string: serverURL) else {
            lastError = "연결 주소가 올바르지 않습니다"
            return
        }
        let manager = SocketManager(
            socketURL: url,
            config: [
                .log(false),
                .compress,
                .reconnects(true),
                .reconnectAttempts(-1),
                .reconnectWait(1),
                .reconnectWaitMax(5),
                .forceWebsockets(true)
            ]
        )
        self.manager = manager
        let socket = manager.defaultSocket
        self.socket = socket

        socket.on(clientEvent: .connect) { [weak self] _, _ in
            Task { @MainActor in
                self?.isConnected = true
            }
        }
        socket.on(clientEvent: .disconnect) { [weak self] _, _ in
            Task { @MainActor in
                self?.isConnected = false
            }
        }
        socket.on(clientEvent: .reconnect) { [weak self] _, _ in
            Task { @MainActor in
                self?.onReconnect?()
            }
        }
        socket.on(clientEvent: .error) { [weak self] data, _ in
            Task { @MainActor in
                self?.lastError = String(describing: data.first ?? "socket error")
            }
        }

        bindServerEvents(socket)
        socket.connect()
    }

    func disconnect() {
        socket?.removeAllHandlers()
        socket?.disconnect()
        socket = nil
        manager = nil
        isConnected = false
    }

    private func bindServerEvents(_ socket: SocketIOClient) {
        socket.on(ServerEvents.roomState) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let state = Self.decode(RoomState.self, from: dict) else { return }
            Task { @MainActor in self?.onRoomState?(state) }
        }
        socket.on(ServerEvents.peerJoined) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let peerDict = dict["peer"] as? [String: Any],
                  let roomDict = dict["room"] as? [String: Any],
                  let peer = Self.decode(RoomParticipant.self, from: peerDict),
                  let room = Self.decode(RoomState.self, from: roomDict) else { return }
            Task { @MainActor in self?.onPeerJoined?(peer, room) }
        }
        socket.on(ServerEvents.peerLeft) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let peerId = dict["peerId"] as? String,
                  let roomDict = dict["room"] as? [String: Any],
                  let room = Self.decode(RoomState.self, from: roomDict) else { return }
            Task { @MainActor in self?.onPeerLeft?(peerId, room) }
        }
        socket.on(ServerEvents.peerUpdated) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let peerDict = dict["peer"] as? [String: Any],
                  let peer = Self.decode(RoomParticipant.self, from: peerDict) else { return }
            Task { @MainActor in self?.onPeerUpdated?(peer) }
        }
        socket.on(ServerEvents.hostChanged) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let roomDict = dict["room"] as? [String: Any],
                  let room = Self.decode(RoomState.self, from: roomDict) else { return }
            let host = dict["hostPeerId"] as? String
            Task { @MainActor in self?.onHostChanged?(host, room) }
        }
        socket.on(ServerEvents.allCallStarted) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let roomDict = dict["room"] as? [String: Any],
                  let room = Self.decode(RoomState.self, from: roomDict) else { return }
            Task { @MainActor in self?.onAllCallStarted?(room) }
        }
        socket.on(ServerEvents.allCallStopped) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let roomDict = dict["room"] as? [String: Any],
                  let room = Self.decode(RoomState.self, from: roomDict) else { return }
            Task { @MainActor in self?.onAllCallStopped?(room) }
        }
        socket.on(ServerEvents.captionText) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let fromPeerId = dict["fromPeerId"] as? String,
                  let nickname = dict["nickname"] as? String,
                  let text = dict["text"] as? String else { return }
            let interim = dict["interim"] as? Bool ?? false
            let at = dict["at"] as? String ?? ISO8601DateFormatter().string(from: Date())
            let role = IntercomRole.fromWire(dict["role"] as? String ?? "crew")
            let line = CaptionLine(
                id: "\(at)-\(fromPeerId)-\(interim ? "i" : "f")",
                fromPeerId: fromPeerId,
                nickname: nickname,
                role: role,
                text: text,
                interim: interim,
                at: at
            )
            Task { @MainActor in self?.onCaption?(line) }
        }
        socket.on(ServerEvents.macro) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let fromPeerId = dict["fromPeerId"] as? String,
                  let nickname = dict["nickname"] as? String,
                  let label = dict["label"] as? String else { return }
            Task { @MainActor in self?.onMacro?(fromPeerId, nickname, label) }
        }
        socket.on(ServerEvents.callPing) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let fromPeerId = dict["fromPeerId"] as? String,
                  let nickname = dict["nickname"] as? String else { return }
            Task { @MainActor in self?.onCallPing?(fromPeerId, nickname) }
        }
        socket.on(ServerEvents.signalOffer) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let fromPeerId = dict["fromPeerId"] as? String,
                  let sdp = dict["sdp"] as? String else { return }
            Task { @MainActor in self?.onOffer?(fromPeerId, sdp) }
        }
        socket.on(ServerEvents.signalAnswer) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let fromPeerId = dict["fromPeerId"] as? String,
                  let sdp = dict["sdp"] as? String else { return }
            Task { @MainActor in self?.onAnswer?(fromPeerId, sdp) }
        }
        socket.on(ServerEvents.signalIce) { [weak self] data, _ in
            guard let dict = data.first as? [String: Any],
                  let fromPeerId = dict["fromPeerId"] as? String else { return }
            let candidate = dict["candidate"] as? [String: Any]
            Task { @MainActor in self?.onIce?(fromPeerId, candidate) }
        }
        socket.on(ServerEvents.error) { [weak self] data, _ in
            if let dict = data.first as? [String: Any], let message = dict["message"] as? String {
                Task { @MainActor in self?.lastError = message }
            }
        }
    }

    func join(
        roomId: String,
        nickname: String,
        role: IntercomRole,
        channel: ChannelId,
        peerId: String,
        joinToken: String,
        loginToken: String = ""
    ) async throws -> (RoomParticipant, RoomState) {
        guard let socket else { throw SignalingError.notConnected }
        var payload: [String: Any] = [
            "roomId": roomId,
            "nickname": nickname,
            "role": role.rawValue,
            "channel": channel.rawValue,
            "peerId": peerId,
            "joinToken": joinToken
        ]
        if !loginToken.isEmpty {
            payload["loginToken"] = loginToken
        }
        return try await withCheckedThrowingContinuation { cont in
            socket.emitWithAck(ClientEvents.roomJoin, payload).timingOut(after: 12) { data in
                guard let dict = data.first as? [String: Any] else {
                    cont.resume(throwing: SignalingError.badAck)
                    return
                }
                let ok = dict["ok"] as? Bool ?? false
                guard ok,
                      let selfDict = dict["self"] as? [String: Any],
                      let roomDict = dict["room"] as? [String: Any],
                      let selfPeer = Self.decode(RoomParticipant.self, from: selfDict),
                      let room = Self.decode(RoomState.self, from: roomDict)
                else {
                    let message = dict["message"] as? String ?? "입장 실패"
                    cont.resume(throwing: SignalingError.message(message))
                    return
                }
                cont.resume(returning: (selfPeer, room))
            }
        }
    }

    func leave() {
        socket?.emit(ClientEvents.roomLeave)
    }

    func emit(_ event: String, _ items: [Any] = []) {
        socket?.emit(event, items)
    }

    func setChannel(_ channel: ChannelId) {
        socket?.emit(ClientEvents.channelSet, ["channel": channel.rawValue])
    }

    func setMuted(_ muted: Bool) {
        socket?.emit(ClientEvents.muteSet, ["muted": muted])
    }

    func setTally(targetPeerId: String, tally: TallyState) {
        socket?.emit(ClientEvents.tallySet, [
            "targetPeerId": targetPeerId,
            "tally": tally.rawValue
        ])
    }

    func startAllCall() { socket?.emit(ClientEvents.allCallStart) }
    func stopAllCall() { socket?.emit(ClientEvents.allCallStop) }

    func setTransmitTarget(_ target: String) {
        socket?.emit(ClientEvents.transmitTargetSet, ["target": target])
    }

    func setTransmitScope(scope: String, peerIds: [String]? = nil, teamSlots: [Int]? = nil) {
        var payload: [String: Any] = ["scope": scope]
        if let peerIds { payload["peerIds"] = peerIds }
        if let teamSlots { payload["teamSlots"] = teamSlots }
        socket?.emit(ClientEvents.transmitTargetSet, payload)
    }

    func setCrossAllow(targetPeerId: String, allow: Bool) {
        socket?.emit(ClientEvents.crossAllowSet, [
            "targetPeerId": targetPeerId,
            "allow": allow
        ])
    }

    func sendCaption(text: String, interim: Bool) {
        socket?.emit(ClientEvents.captionText, ["text": text, "interim": interim])
    }

    func sendMacro(_ macroId: MacroId) {
        socket?.emit(ClientEvents.macroSend, ["macroId": macroId.rawValue])
    }

    func callPing(to peerId: String) {
        socket?.emit(ClientEvents.callPing, ["toPeerId": peerId])
    }

    func sendOffer(to peerId: String, sdp: String) {
        socket?.emit(ClientEvents.signalOffer, ["toPeerId": peerId, "sdp": sdp])
    }

    func sendAnswer(to peerId: String, sdp: String) {
        socket?.emit(ClientEvents.signalAnswer, ["toPeerId": peerId, "sdp": sdp])
    }

    func sendIce(to peerId: String, candidate: [String: Any]?) {
        var payload: [String: Any] = ["toPeerId": peerId]
        payload["candidate"] = candidate as Any
        socket?.emit(ClientEvents.signalIce, payload)
    }

    private static func decode<T: Decodable>(_ type: T.Type, from dict: [String: Any]) -> T? {
        guard let data = try? JSONSerialization.data(withJSONObject: dict) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }
}

enum SignalingError: LocalizedError {
    case notConnected
    case badAck
    case message(String)

    var errorDescription: String? {
        switch self {
        case .notConnected: return "서버에 연결되어 있지 않습니다"
        case .badAck: return "서버 응답이 올바르지 않습니다"
        case .message(let text): return text
        }
    }
}
