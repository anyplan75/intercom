import Foundation

/// 아이폰 채널별 상용구 — 기기 로컬 저장. 서버 계약을 바꾸지 않음.
enum PhoneMacroStore {
    private static let prefix = "intercom.phoneMacros."

    static func defaults(for channel: ChannelId) -> [String] {
        switch channel {
        case .ALL:
            return ["대기", "고", "홀드", "컷", "전체 주목"]
        case .VIDEO:
            return ["카메라 준비", "풀샷", "클로즈업", "줌인/아웃", "녹화 시작", "컷"]
        case .AUDIO:
            return ["마이크 온", "뮤트", "BGM 큐", "볼륨 업", "볼륨 다운", "하울링 주의"]
        case .LIGHT:
            return ["암전 대기", "암전", "핀 조명", "풀 조명", "무빙 온", "컬러 전환"]
        case .FLOOR:
            return ["출연자 대기", "입장", "큐 전환", "준비", "소품 확인", "안전 확인"]
        }
    }

    static func load(channel: ChannelId) -> [String] {
        let key = prefix + channel.rawValue
        if let saved = UserDefaults.standard.array(forKey: key) as? [String], !saved.isEmpty {
            return saved
        }
        return defaults(for: channel)
    }

    static func save(channel: ChannelId, items: [String]) {
        UserDefaults.standard.set(items, forKey: prefix + channel.rawValue)
    }
}

enum PhoneCueTone {
    case wait
    case go
    case cut
    case normal

    static func from(_ text: String) -> PhoneCueTone {
        if text.contains("컷") || text.contains("긴급") || text.contains("주목") || text.contains("암전") {
            return .cut
        }
        if text == "고" || text.contains(" 고") || text.hasPrefix("고") {
            return .go
        }
        if text.contains("대기") || text.contains("홀드") {
            return .wait
        }
        return .normal
    }
}
