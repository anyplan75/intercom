import Foundation
import SwiftUI

/// 맥 관제 화면의 탭별 상용구 순서와 색. 기기 안에만 저장한다.
enum MacroLayoutStore {
    private static let orderPrefix = "intercom.macMacros."
    private static let colorPrefix = "intercom.macMacroColors."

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
        let fallback = defaults(for: channel)
        guard let saved = UserDefaults.standard.array(forKey: orderPrefix + channel.rawValue) as? [String], !saved.isEmpty else {
            return fallback
        }
        // 기본 문구가 바뀌어도 저장된 순서를 유지하고, 빠진 기본 문구는 뒤에 붙인다.
        var items = saved.filter { fallback.contains($0) || !$0.isEmpty }
        for item in fallback where !items.contains(item) {
            items.append(item)
        }
        return items
    }

    static func save(channel: ChannelId, items: [String]) {
        UserDefaults.standard.set(items, forKey: orderPrefix + channel.rawValue)
    }

    static func loadColors(channel: ChannelId) -> [String: String] {
        UserDefaults.standard.dictionary(forKey: colorPrefix + channel.rawValue) as? [String: String] ?? [:]
    }

    static func saveColors(channel: ChannelId, colors: [String: String]) {
        UserDefaults.standard.set(colors, forKey: colorPrefix + channel.rawValue)
    }
}

struct MacroPaintChoice: Identifiable {
    let id: String
    let label: String
}

enum MacroPaint {
    static let choices: [MacroPaintChoice] = [
        MacroPaintChoice(id: "auto", label: "기본"),
        MacroPaintChoice(id: "yellow", label: "노랑"),
        MacroPaintChoice(id: "green", label: "초록"),
        MacroPaintChoice(id: "red", label: "빨강"),
        MacroPaintChoice(id: "blue", label: "파랑"),
        MacroPaintChoice(id: "orange", label: "주황"),
        MacroPaintChoice(id: "purple", label: "보라"),
    ]

    static func fill(_ id: String?) -> Color {
        switch id {
        case "yellow": return Color.yellow.opacity(0.85)
        case "green": return Color(hex: 0x22C55E).opacity(0.9)
        case "red": return Color(hex: 0xE23B3B).opacity(0.9)
        case "blue": return Color.blue.opacity(0.85)
        case "orange": return Color.orange.opacity(0.9)
        case "purple": return Color.purple.opacity(0.85)
        default: return Color(hex: 0x0B0E14)
        }
    }

    static func ink(_ id: String?) -> Color {
        guard let id, id != "auto" else { return Color.white }
        return id == "yellow" ? Color.black : Color.white
    }
}
