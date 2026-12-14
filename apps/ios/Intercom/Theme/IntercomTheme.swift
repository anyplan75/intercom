import SwiftUI

enum IntercomTheme {
    static let bg = Color(hex: 0x0D0F12)
    static let panel = Color(hex: 0x161A20)
    static let line = Color(hex: 0x2A313C)
    static let muted = Color(hex: 0x8B95A5)
    static let text = Color(hex: 0xE8EDF5)
    static let accent = Color(hex: 0x3D8BFF)
    static let danger = Color(hex: 0xE23B3B)
    static let preview = Color(hex: 0x22C55E)
    static let program = Color(hex: 0xEF4444)
}

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        let r = Double((hex >> 16) & 0xFF) / 255
        let g = Double((hex >> 8) & 0xFF) / 255
        let b = Double(hex & 0xFF) / 255
        self.init(.sRGB, red: r, green: g, blue: b, opacity: opacity)
    }
}
