import CoreGraphics
import Foundation

/// `@intercom/types` / `server/src/types.ts` 와 100% 동일한 계약

enum IntercomRole: String, Codable, CaseIterable, Identifiable {
    case lead
    case audio
    case video
    case lighting
    case floor

    var id: String { rawValue }

    var label: String {
        switch self {
        case .lead: return "총괄"
        case .audio: return "음향"
        case .video: return "영상"
        case .lighting: return "조명"
        case .floor: return "진행"
        }
    }

    var badgeColorHex: String {
        switch self {
        case .lead: return "E23B3B"
        case .audio: return "F59E0B"
        case .video: return "22C55E"
        case .lighting: return "A78BFA"
        case .floor: return "3D8BFF"
        }
    }

    var defaultChannel: ChannelId {
        switch self {
        case .lead: return .ALL
        case .audio: return .AUDIO
        case .video: return .VIDEO
        case .lighting: return .LIGHT
        case .floor: return .FLOOR
        }
    }

    var canControlAllCall: Bool { self == .lead }
    var canControlTally: Bool { self == .lead }
    var isTallyTarget: Bool { self == .video }

    /// types `MACRO_BY_ROLE` 와 동일 — 공통 + 역할 전용
    var macros: [MacroId] {
        switch self {
        case .lead:
            return MacroId.common + [
                .on_air, .rehearsal, .all_call, .go, .cue_wait,
                .rolling, .cut, .take, .reset, .camera, .audio, .announce,
            ]
        case .audio:
            return MacroId.common + [
                .level_check, .mic_check, .audio, .on_air,
            ]
        case .video:
            return MacroId.common + [
                .rolling, .cut, .angle_fix, .coming, .take, .camera,
            ]
        case .lighting:
            return MacroId.common + [
                .lights_up, .lights_down, .blackout, .go, .cue_wait, .reset, .on_air,
            ]
        case .floor:
            return MacroId.common + [
                .announce, .seats, .cue_wait, .go, .coming, .on_air, .rehearsal,
            ]
        }
    }

    /// 옛 wire 호환
    static func fromWire(_ raw: String) -> IntercomRole {
        switch raw {
        case "lead", "director", "switcher": return .lead
        case "audio": return .audio
        case "video", "camera": return .video
        case "lighting": return .lighting
        case "floor": return .floor
        default: return .video
        }
    }
}

enum ChannelId: String, Codable, CaseIterable, Identifiable {
    case ALL, VIDEO, AUDIO, LIGHT, FLOOR
    var id: String { rawValue }

    var label: String {
        switch self {
        case .ALL: return "전체"
        case .VIDEO: return "영상"
        case .AUDIO: return "음향"
        case .LIGHT: return "조명"
        case .FLOOR: return "진행"
        }
    }

    static func fromWire(_ raw: String) -> ChannelId {
        switch raw {
        case "ALL": return .ALL
        case "VIDEO", "CAM": return .VIDEO
        case "AUDIO": return .AUDIO
        case "LIGHT": return .LIGHT
        case "FLOOR", "STAGE": return .FLOOR
        default: return .ALL
        }
    }
}

enum TallyState: String, Codable, CaseIterable {
    case none
    case preview
    case program
}

enum ConnectionBadge: String {
    case local
    case relay
    case reconnecting

    var label: String {
        switch self {
        case .local: return "로컬 직통"
        case .relay: return "외부 중계"
        case .reconnecting: return "재연결 중"
        }
    }
}

enum CaptionSize: String, CaseIterable, Identifiable {
    case sm, md, lg
    var id: String { rawValue }
    var label: String {
        switch self {
        case .sm: return "작게"
        case .md: return "보통"
        case .lg: return "크게"
        }
    }
    var fontSize: CGFloat {
        switch self {
        case .sm: return 14
        case .md: return 16
        case .lg: return 18
        }
    }

    /// 그룹(역할) 자막 — 기본보다 더 큼
    var groupFontSize: CGFloat { fontSize * 1.35 }
}

enum MacroId: String, Codable, CaseIterable, Identifiable {
    case standby
    case ready
    case on_air
    case rehearsal
    case rolling
    case cut
    case hold
    case go
    case cue_wait
    case all_call
    case camera
    case audio
    case level_check
    case mic_check
    case angle_fix
    case quiet
    case reset
    case clear
    case coming
    case take
    case lights_up
    case lights_down
    case blackout
    case announce
    case seats

    var id: String { rawValue }

    /// types `MACRO_COMMON` 과 동일
    static let common: [MacroId] = [.standby, .ready, .hold, .quiet, .clear]

    var label: String {
        switch self {
        case .standby: return "대기"
        case .ready: return "준비"
        case .on_air: return "온에어"
        case .rehearsal: return "리허설"
        case .rolling: return "롤링"
        case .cut: return "컷"
        case .hold: return "홀드"
        case .go: return "고"
        case .cue_wait: return "큐 대기"
        case .all_call: return "올콜"
        case .camera: return "카메라"
        case .audio: return "오디오"
        case .level_check: return "레벨 확인"
        case .mic_check: return "마이크 체크"
        case .angle_fix: return "앵글 수정"
        case .quiet: return "조용히"
        case .reset: return "리셋"
        case .clear: return "클리어"
        case .coming: return "갑니다"
        case .take: return "테이크"
        case .lights_up: return "조명 업"
        case .lights_down: return "조명 다운"
        case .blackout: return "암전"
        case .announce: return "안내"
        case .seats: return "착석"
        }
    }
}

enum ClientEvents {
    static let roomJoin = "room:join"
    static let roomLeave = "room:leave"
    static let channelSet = "channel:set"
    static let muteSet = "mute:set"
    static let tallySet = "tally:set"
    static let allCallStart = "all-call:start"
    static let allCallStop = "all-call:stop"
    static let captionText = "caption:text"
    static let macroSend = "macro:send"
    static let callPing = "call:ping"
    static let signalOffer = "signal:offer"
    static let signalAnswer = "signal:answer"
    static let signalIce = "signal:ice"
}

enum ServerEvents {
    static let roomState = "room:state"
    static let peerJoined = "peer:joined"
    static let peerLeft = "peer:left"
    static let peerUpdated = "peer:updated"
    static let hostChanged = "host:changed"
    static let allCallStarted = "all-call:started"
    static let allCallStopped = "all-call:stopped"
    static let captionText = "caption:text"
    static let macro = "macro:event"
    static let callPing = "call:ping"
    static let signalOffer = "signal:offer"
    static let signalAnswer = "signal:answer"
    static let signalIce = "signal:ice"
    static let error = "error"
}

struct IceServerConfig: Codable {
    let urls: IceURLValue
    let username: String?
    let credential: String?

    enum IceURLValue: Codable {
        case single(String)
        case list([String])

        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if let one = try? container.decode(String.self) {
                self = .single(one)
            } else {
                self = .list(try container.decode([String].self))
            }
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.singleValueContainer()
            switch self {
            case .single(let value): try container.encode(value)
            case .list(let value): try container.encode(value)
            }
        }

        var all: [String] {
            switch self {
            case .single(let value): return [value]
            case .list(let value): return value
            }
        }
    }
}

struct IceConfigResponse: Codable {
    let iceServers: [IceServerConfig]
    let expiresAt: Int?
}

struct RoomParticipant: Codable, Identifiable, Hashable {
    var peerId: String
    var socketId: String
    var nickname: String
    var role: IntercomRole
    var channel: ChannelId
    var muted: Bool
    var tally: TallyState
    var joinedAt: String
    var isHost: Bool
    /// 총괄 송신 대상: all | lead | audio | video | lighting | floor
    var transmitTarget: String

    init(
        peerId: String,
        socketId: String,
        nickname: String,
        role: IntercomRole,
        channel: ChannelId,
        muted: Bool,
        tally: TallyState,
        joinedAt: String,
        isHost: Bool,
        transmitTarget: String = "all"
    ) {
        self.peerId = peerId
        self.socketId = socketId
        self.nickname = nickname
        self.role = role
        self.channel = channel
        self.muted = muted
        self.tally = tally
        self.joinedAt = joinedAt
        self.isHost = isHost
        self.transmitTarget = transmitTarget
    }

    enum CodingKeys: String, CodingKey {
        case peerId, socketId, nickname, role, channel, muted, tally, joinedAt, isHost, transmitTarget
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        peerId = try c.decode(String.self, forKey: .peerId)
        socketId = try c.decode(String.self, forKey: .socketId)
        nickname = try c.decode(String.self, forKey: .nickname)
        role = IntercomRole.fromWire(try c.decode(String.self, forKey: .role))
        channel = ChannelId.fromWire(try c.decode(String.self, forKey: .channel))
        muted = try c.decode(Bool.self, forKey: .muted)
        tally = try c.decode(TallyState.self, forKey: .tally)
        joinedAt = try c.decode(String.self, forKey: .joinedAt)
        isHost = try c.decode(Bool.self, forKey: .isHost)
        transmitTarget = try c.decodeIfPresent(String.self, forKey: .transmitTarget) ?? "all"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(peerId, forKey: .peerId)
        try c.encode(socketId, forKey: .socketId)
        try c.encode(nickname, forKey: .nickname)
        try c.encode(role.rawValue, forKey: .role)
        try c.encode(channel.rawValue, forKey: .channel)
        try c.encode(muted, forKey: .muted)
        try c.encode(tally.rawValue, forKey: .tally)
        try c.encode(joinedAt, forKey: .joinedAt)
        try c.encode(isHost, forKey: .isHost)
        try c.encode(transmitTarget, forKey: .transmitTarget)
    }

    var id: String { peerId }
}

struct RoomState: Codable {
    var roomId: String
    var hostPeerId: String?
    var allCallActive: Bool
    var participants: [RoomParticipant]
}

struct CaptionLine: Identifiable, Hashable {
    let id: String
    let fromPeerId: String
    let nickname: String
    let role: IntercomRole
    let text: String
    let interim: Bool
    let at: String
}

struct JoinFormValues {
    var serverURL: String
    var roomId: String
    var nickname: String
    var role: IntercomRole
    var channel: ChannelId
}
