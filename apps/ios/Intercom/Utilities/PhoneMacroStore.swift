import Foundation
import SwiftUI

/// 아이폰·아이패드 채널별 상용구 — 기기 로컬 저장. 서버 계약을 바꾸지 않음.
enum PhoneMacroStore {
    private static let prefix = "intercom.phoneMacros."
    private static let colorPrefix = "intercom.phoneMacroColors."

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

    static func loadColors(channel: ChannelId) -> [String: String] {
        UserDefaults.standard.dictionary(forKey: colorPrefix + channel.rawValue) as? [String: String] ?? [:]
    }

    static func saveColors(channel: ChannelId, colors: [String: String]) {
        UserDefaults.standard.set(colors, forKey: colorPrefix + channel.rawValue)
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

/// 상용구 버튼 색. 저장값은 이름만 두고, 다시 켜도 같은 색을 쓴다.
struct PhoneMacroPaintChoice: Identifiable {
    let id: String
    let label: String
}

enum PhoneMacroPaint {
    static let choices: [PhoneMacroPaintChoice] = [
        PhoneMacroPaintChoice(id: "auto", label: "기본"),
        PhoneMacroPaintChoice(id: "yellow", label: "노랑"),
        PhoneMacroPaintChoice(id: "green", label: "초록"),
        PhoneMacroPaintChoice(id: "red", label: "빨강"),
        PhoneMacroPaintChoice(id: "blue", label: "파랑"),
        PhoneMacroPaintChoice(id: "orange", label: "주황"),
        PhoneMacroPaintChoice(id: "purple", label: "보라"),
    ]

    static func fill(_ id: String?, item: String) -> Color {
        switch id {
        case "yellow": return Color.yellow.opacity(0.85)
        case "green": return IntercomTheme.preview.opacity(0.9)
        case "red": return IntercomTheme.danger.opacity(0.9)
        case "blue": return Color.blue.opacity(0.85)
        case "orange": return Color.orange.opacity(0.9)
        case "purple": return Color.purple.opacity(0.85)
        default:
            switch PhoneCueTone.from(item) {
            case .wait: return Color.yellow.opacity(0.25)
            case .go: return IntercomTheme.preview.opacity(0.25)
            case .cut: return IntercomTheme.danger.opacity(0.25)
            case .normal: return IntercomTheme.panel
            }
        }
    }

    static func ink(_ id: String?, item: String) -> Color {
        if let id, id != "auto" { return id == "yellow" ? Color.black : Color.white }
        return PhoneCueTone.from(item) == .normal ? IntercomTheme.text : Color.white
    }
}
