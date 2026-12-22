import CoreGraphics
import Foundation

/// `@intercom/types` / `server/src/types.ts` 와 100% 동일한 계약

enum IntercomRole: String, Codable, CaseIterable, Identifiable {
    case lead
    case mid
    case team
    case crew
    case ops
    case guest

    var id: String { rawValue }

    var label: String {
        switch self {
        case .lead: return "총괄감독"
        case .mid: return "부서감독"
        case .team: return "팀장"
        case .crew: return "팀원"
        case .ops: return "상황실"
        case .guest: return "게스트(폐기)"
        }
    }

    /// 일반 입장 피커 — 게스트·상황실(링크 전용) 제외
    static var joinPickerCases: [IntercomRole] {
        [.mid, .crew]
    }

    var badgeColorHex: String {
        switch self {
        case .lead: return "E23B3B"
        case .mid: return "F59E0B"
        case .team: return "22C55E"
        case .crew: return "3D8BFF"
        case .ops: return "A78BFA"
        case .guest: return "94A3B8"
        }
    }

    var defaultChannel: ChannelId {
        switch self {
        case .lead, .mid, .team, .crew, .ops, .guest: return .ALL
        }
    }

    /// 트리 음성 역할 (상황실·게스트 제외)
    var isCrew: Bool {
        self == .lead || self == .mid || self == .team || self == .crew
    }
    var isOps: Bool { self == .ops }
    var canControlAllCall: Bool { self == .lead }
    var canControlTally: Bool { self == .lead }
    var isTallyTarget: Bool { self == .crew }
    var canSetVoiceAccess: Bool { self == .lead }
    var canSetTransmitTarget: Bool { self == .lead || self == .mid || self == .team }
    var canSetCrossAllow: Bool { self == .mid || self == .team || self == .crew }

    /// 오프라인 최소 폴백 — 서버 `GET /api/presets/macros` 가 권위
    var macros: [MacroId] {
        switch self {
        case .ops, .guest:
            return []
        default:
            return [.standby, .go, .hold, .cut]
        }
    }

    /// 옛 wire 호환 (부서→트리)
    static func fromWire(_ raw: String) -> IntercomRole {
        switch raw {
        case "lead", "director", "switcher", "commander": return .lead
        case "mid", "supervisor", "audio", "video", "lighting", "floor", "stage": return .mid
        case "team": return .team
        case "crew", "camera", "member": return .crew
        case "ops", "situation": return .ops
        case "guest", "observer": return .guest
        default: return .crew
        }
    }
}

enum VoiceAccess: String, Codable {
    case voice
    case caption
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
        case .FLOOR: return "무대"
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

    /// @deprecated 역할별 macros만 사용
    static let common: [MacroId] = []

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
    static let transmitTargetSet = "transmit-target:set"
    static let crossAllowSet = "cross-allow:set"
    static let voiceAccessSet = "voice-access:set"
    static let voiceClipEnqueue = "voice-clip:enqueue"
    static let voiceClipCancel = "voice-clip:cancel"
    static let voiceClipEnded = "voice-clip:ended"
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
    static let voiceQueueState = "voice-queue:state"
    static let voiceClipGrant = "voice-clip:grant"
    static let voiceClipPlaying = "voice-clip:playing"
    static let voiceClipStop = "voice-clip:stop"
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
    var phone: String
    var role: IntercomRole
    var channel: ChannelId
    var muted: Bool
    var tally: TallyState
    var joinedAt: String
    var isHost: Bool
    /// 총괄 송신 대상: all | lead | mid | team | crew | ops | guest
    var transmitTarget: String
    /// 트리 송신 범위: directors | teams | members
    var transmitScope: String
    var transmitPeerIds: [String]
    var transmitTeamSlots: [Int]
    var crossAllowPeerIds: [String]
    var transmitCustomized: Bool
    /// 게스트·상황실 음성 권한. 트리 음성 역할은 항상 voice
    var voiceAccess: VoiceAccess
    /// 가지 경로 (enterprise). mid="1", team="1.07", crew="1.07.03"
    var branchPath: String
    var parentPeerId: String?

    init(
        peerId: String,
        socketId: String,
        nickname: String,
        phone: String = "",
        role: IntercomRole,
        channel: ChannelId,
        muted: Bool,
        tally: TallyState,
        joinedAt: String,
        isHost: Bool,
        transmitTarget: String = "all",
        transmitScope: String = "members",
        transmitPeerIds: [String] = [],
        transmitTeamSlots: [Int] = [],
        crossAllowPeerIds: [String] = [],
        transmitCustomized: Bool = false,
        voiceAccess: VoiceAccess = .voice,
        branchPath: String = "",
        parentPeerId: String? = nil
    ) {
        self.peerId = peerId
        self.socketId = socketId
        self.nickname = nickname
        self.phone = phone
        self.role = role
        self.channel = channel
        self.muted = muted
        self.tally = tally
        self.joinedAt = joinedAt
        self.isHost = isHost
        self.transmitTarget = transmitTarget
        self.transmitScope = transmitScope
        self.transmitPeerIds = transmitPeerIds
        self.transmitTeamSlots = transmitTeamSlots
        self.crossAllowPeerIds = crossAllowPeerIds
        self.transmitCustomized = transmitCustomized
        self.voiceAccess = role.isCrew ? .voice : voiceAccess
        self.branchPath = branchPath
        self.parentPeerId = parentPeerId
    }

    enum CodingKeys: String, CodingKey {
        case peerId, socketId, nickname, phone, role, channel, muted, tally, joinedAt, isHost
        case transmitTarget, transmitScope, transmitPeerIds, transmitTeamSlots, crossAllowPeerIds, transmitCustomized
        case voiceAccess, branchPath, parentPeerId
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        peerId = try c.decode(String.self, forKey: .peerId)
        socketId = try c.decode(String.self, forKey: .socketId)
        nickname = try c.decode(String.self, forKey: .nickname)
        phone = try c.decodeIfPresent(String.self, forKey: .phone) ?? ""
        role = IntercomRole.fromWire(try c.decode(String.self, forKey: .role))
        channel = ChannelId.fromWire(try c.decode(String.self, forKey: .channel))
        muted = try c.decode(Bool.self, forKey: .muted)
        tally = try c.decode(TallyState.self, forKey: .tally)
        joinedAt = try c.decode(String.self, forKey: .joinedAt)
        isHost = try c.decode(Bool.self, forKey: .isHost)
        transmitTarget = try c.decodeIfPresent(String.self, forKey: .transmitTarget) ?? "all"
        transmitScope = try c.decodeIfPresent(String.self, forKey: .transmitScope) ?? (role == .lead ? "directors" : "members")
        transmitPeerIds = try c.decodeIfPresent([String].self, forKey: .transmitPeerIds) ?? []
        transmitTeamSlots = try c.decodeIfPresent([Int].self, forKey: .transmitTeamSlots) ?? []
        crossAllowPeerIds = try c.decodeIfPresent([String].self, forKey: .crossAllowPeerIds) ?? []
        transmitCustomized = try c.decodeIfPresent(Bool.self, forKey: .transmitCustomized) ?? false
        let rawAccess = try c.decodeIfPresent(String.self, forKey: .voiceAccess)
        if role.isCrew {
            voiceAccess = .voice
        } else if rawAccess == "voice" {
            voiceAccess = .voice
        } else {
            voiceAccess = .caption
        }
        branchPath = try c.decodeIfPresent(String.self, forKey: .branchPath) ?? ""
        parentPeerId = try c.decodeIfPresent(String.self, forKey: .parentPeerId)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(peerId, forKey: .peerId)
        try c.encode(socketId, forKey: .socketId)
        try c.encode(nickname, forKey: .nickname)
        try c.encode(phone, forKey: .phone)
        try c.encode(role.rawValue, forKey: .role)
        try c.encode(channel.rawValue, forKey: .channel)
        try c.encode(muted, forKey: .muted)
        try c.encode(tally.rawValue, forKey: .tally)
        try c.encode(joinedAt, forKey: .joinedAt)
        try c.encode(isHost, forKey: .isHost)
        try c.encode(transmitTarget, forKey: .transmitTarget)
        try c.encode(transmitScope, forKey: .transmitScope)
        try c.encode(transmitPeerIds, forKey: .transmitPeerIds)
        try c.encode(transmitTeamSlots, forKey: .transmitTeamSlots)
        try c.encode(crossAllowPeerIds, forKey: .crossAllowPeerIds)
        try c.encode(transmitCustomized, forKey: .transmitCustomized)
        try c.encode(voiceAccess.rawValue, forKey: .voiceAccess)
        try c.encode(branchPath, forKey: .branchPath)
        try c.encodeIfPresent(parentPeerId, forKey: .parentPeerId)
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

enum EntryMode: String {
    case host
    case join
}

struct JoinFormValues {
    var serverURL: String
    var roomId: String
    var nickname: String
    /// host: 앱을 연 총괄 / join: 비밀번호 입장
    var entryMode: EntryMode = .join
    /// 초대자·입장자가 쓰는 초대 비밀번호
    var inviteSecret: String = ""
    var role: IntercomRole
    var channel: ChannelId
    var phone: String = ""
    var password: String = ""
    var loginToken: String = ""
}

struct LoginResponse: Decodable {
    let ok: Bool
    let token: String?
    let name: String?
    let phone: String?
    let message: String?
}

struct RosterMember: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var phone: String
    var role: IntercomRole
    var branchPath: String
    var deptSlot: Int
}

struct RosterListResponse: Decodable {
    let ok: Bool
    let members: [RosterMember]?
    let message: String?
}

struct JoinTokenRoomChoice: Decodable {
    let roomId: String?
}

struct JoinTokenResponse: Decodable {
    let ok: Bool
    let token: String?
    let exp: Int?
    let created: Bool?
    let message: String?
    let roomId: String?
    let inviteSecret: String?
    let code: String?
    let rooms: [JoinTokenRoomChoice]?
}

struct InviteOverlapError: LocalizedError {
    let message: String
    let rooms: [String]
    var errorDescription: String? { message }
}

struct MintedJoin {
    let token: String
    let roomId: String
    let inviteSecret: String
}
