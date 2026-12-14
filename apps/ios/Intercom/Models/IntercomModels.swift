import CoreGraphics
import Foundation

/// `@intercom/types` / `server/src/types.ts` 와 100% 동일한 계약

enum IntercomRole: String, Codable, CaseIterable, Identifiable {
    case director
    case switcher
    case camera
    case audio

    var id: String { rawValue }

    var label: String {
        switch self {
        case .director: return "감독"
        case .switcher: return "스위처"
        case .camera: return "카메라"
        case .audio: return "음향"
        }
    }

    var badgeColorHex: String {
        switch self {
        case .director: return "E23B3B"
        case .switcher: return "3D8BFF"
        case .camera: return "22C55E"
        case .audio: return "F59E0B"
        }
    }

    /// types `MACRO_BY_ROLE` 와 동일 — 공통 + 역할 전용
    var macros: [MacroId] {
        switch self {
        case .director:
            return MacroId.common + [
                .on_air, .rehearsal, .all_call, .go, .cue_wait,
                .rolling, .cut, .take, .reset, .camera, .audio,
            ]
        case .switcher:
            return MacroId.common + [
                .on_air, .rolling, .cut, .take, .go, .cue_wait, .reset, .camera,
            ]
        case .camera:
            return MacroId.common + [
                .rolling, .cut, .angle_fix, .coming, .take, .camera,
            ]
        case .audio:
            return MacroId.common + [
                .level_check, .mic_check, .audio, .on_air,
            ]
        }
    }
}

enum ChannelId: String, Codable, CaseIterable, Identifiable {
    case ALL, CAM, STAGE
    var id: String { rawValue }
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
        case .sm: return 12
        case .md: return 15
        case .lg: return 18
        }
    }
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
