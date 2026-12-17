import SwiftUI
import UIKit

struct ConnectionBadgeView: View {
    let badge: ConnectionBadge

    var body: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(dotColor)
                .frame(width: 7, height: 7)
            Text(badge.label)
                .font(.caption2.weight(.semibold))
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(bgColor)
        .foregroundStyle(fgColor)
        .clipShape(Capsule())
        .overlay(Capsule().stroke(fgColor.opacity(0.35), lineWidth: 1))
    }

    private var dotColor: Color {
        switch badge {
        case .local: return IntercomTheme.preview
        case .relay: return Color.orange
        case .reconnecting: return IntercomTheme.danger
        }
    }

    private var bgColor: Color { dotColor.opacity(0.15) }
    private var fgColor: Color { dotColor }
}

struct RoleBadge: View {
    let role: IntercomRole
    var body: some View {
        Text(role.label)
            .font(.caption2.weight(.bold))
            .padding(.horizontal, 6)
            .padding(.vertical, 3)
            .background(Color(hexString: role.badgeColorHex).opacity(0.2))
            .foregroundStyle(Color(hexString: role.badgeColorHex))
            .clipShape(Capsule())
    }
}

extension Color {
    init(hexString: String) {
        let cleaned = hexString.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&value)
        self.init(hex: UInt32(value))
    }
}

/// PTT는 누르고 있는 동안만 송신한다. SwiftUI 손짓은 화면이 다시 그려지면
/// 손가락을 떼지 않아도 끝날 수 있어, 터치가 끝날 때까지 유지를 UIKit이 맡는다.
struct PTTHoldPad: UIViewRepresentable {
    let held: Bool
    let onChange: (Bool) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onChange: onChange)
    }

    func makeUIView(context: Context) -> PTTHoldUIView {
        let view = PTTHoldUIView()
        view.onChange = { context.coordinator.onChange($0) }
        view.apply(held: held)
        return view
    }

    func updateUIView(_ view: PTTHoldUIView, context: Context) {
        context.coordinator.onChange = onChange
        view.onChange = { context.coordinator.onChange($0) }
        view.apply(held: held)
    }

    final class Coordinator {
        var onChange: (Bool) -> Void
        init(onChange: @escaping (Bool) -> Void) {
            self.onChange = onChange
        }
    }
}

final class PTTHoldUIView: UIView {
    var onChange: ((Bool) -> Void)?
    private let label = UILabel()
    private var holding = false

    override init(frame: CGRect) {
        super.init(frame: frame)
        isMultipleTouchEnabled = false
        isExclusiveTouch = true
        isAccessibilityElement = true
        accessibilityTraits = .button
        label.textAlignment = .center
        label.font = .systemFont(ofSize: 22, weight: .heavy)
        label.isUserInteractionEnabled = false
        addSubview(label)
        layer.cornerRadius = 16
        layer.borderWidth = 2
        apply(held: false)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        label.frame = bounds
    }

    func apply(held: Bool) {
        label.text = held ? "송신 중" : "PTT"
        accessibilityLabel = label.text
        if held {
            backgroundColor = UIColor(red: 0x22 / 255, green: 0xC5 / 255, blue: 0x5E / 255, alpha: 1)
            label.textColor = .black
            layer.borderColor = UIColor(red: 0x22 / 255, green: 0xC5 / 255, blue: 0x5E / 255, alpha: 1).cgColor
        } else {
            backgroundColor = UIColor(red: 0x0D / 255, green: 0x0F / 255, blue: 0x12 / 255, alpha: 1)
            label.textColor = UIColor(red: 0xE8 / 255, green: 0xED / 255, blue: 0xF5 / 255, alpha: 1)
            layer.borderColor = UIColor(red: 0x2A / 255, green: 0x31 / 255, blue: 0x3C / 255, alpha: 1).cgColor
        }
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard !holding else { return }
        holding = true
        onChange?(true)
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        endHold()
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
        endHold()
    }

    private func endHold() {
        guard holding else { return }
        holding = false
        onChange?(false)
    }
}

struct LevelMeterView: View {
    let level: CGFloat
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(IntercomTheme.line.opacity(0.7))
                Capsule()
                    .fill(
                        LinearGradient(
                            colors: [IntercomTheme.preview, Color.yellow, IntercomTheme.danger],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    )
                    .frame(width: max(4, geo.size.width * min(1, max(0, level))))
            }
        }
        .frame(height: 8)
    }
}

struct ChannelTabs: View {
    let active: ChannelId
    let onChange: (ChannelId) -> Void

    var body: some View {
        HStack(spacing: 4) {
            ForEach(ChannelId.allCases) { channel in
                Button(channel.label) { onChange(channel) }
                    .font(.subheadline.weight(.bold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(active == channel ? IntercomTheme.accent : Color.clear)
                    .foregroundStyle(active == channel ? Color.white : IntercomTheme.muted)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
        .padding(4)
        .background(IntercomTheme.bg)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntercomTheme.line, lineWidth: 1))
    }
}

struct AllCallBanner: View {
    let active: Bool
    let canControl: Bool
    let onStart: () -> Void
    let onStop: () -> Void

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(active ? "ALL-CALL 진행 중" : "ALL-CALL")
                    .font(.subheadline.weight(.bold))
                Text("감독이 전 채널에 긴급 호출합니다")
                    .font(.caption2)
                    .opacity(0.85)
            }
            Spacer()
            if canControl {
                Button(active ? "종료" : "시작") {
                    active ? onStop() : onStart()
                }
                .font(.caption.weight(.bold))
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(active ? Color.white : IntercomTheme.danger)
                .foregroundStyle(active ? IntercomTheme.danger : Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
        .padding(12)
        .foregroundStyle(active ? Color.white : IntercomTheme.muted)
        .background(active ? IntercomTheme.danger.opacity(0.92) : IntercomTheme.panel)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(active ? IntercomTheme.danger : IntercomTheme.line, lineWidth: 1)
        )
    }
}

struct MacroBar: View {
    let role: IntercomRole
    let onSend: (MacroId) -> Void
    var compact: Bool = true

    var body: some View {
        if compact {
            FlowLayout(spacing: 6) {
                ForEach(role.macros) { macro in
                    Button(macro.label) { onSend(macro) }
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(IntercomTheme.panel)
                        .foregroundStyle(IntercomTheme.text)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(IntercomTheme.line, lineWidth: 1))
                }
            }
        } else {
            let columns = [GridItem(.flexible()), GridItem(.flexible())]
            VStack(alignment: .leading, spacing: 8) {
                Text("상용구")
                    .font(.subheadline.weight(.semibold))
                LazyVGrid(columns: columns, spacing: 8) {
                    ForEach(role.macros) { macro in
                        Button(macro.label) { onSend(macro) }
                            .font(.subheadline.weight(.medium))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(IntercomTheme.panel)
                            .foregroundStyle(IntercomTheme.text)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntercomTheme.line, lineWidth: 1))
                    }
                }
            }
        }
    }
}

/// 간단한 가로 줄바꿈 레이아웃 (상용구 칩용)
struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxW = proposal.width ?? .infinity
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowH: CGFloat = 0
        var totalH: CGFloat = 0
        var totalW: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x + size.width > maxW, x > 0 {
                y += rowH + spacing
                x = 0
                rowH = 0
            }
            x += size.width + spacing
            rowH = max(rowH, size.height)
            totalW = max(totalW, x - spacing)
            totalH = y + rowH
        }
        return CGSize(width: totalW, height: totalH)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowH: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x + size.width > bounds.maxX, x > bounds.minX {
                y += rowH + spacing
                x = bounds.minX
                rowH = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowH = max(rowH, size.height)
        }
    }
}

struct PTTButton: View {
    let isHeld: Bool
    let onHoldChange: (Bool) -> Void

    var body: some View {
        Text(isHeld ? "PTT ON" : "PTT 홀드")
            .font(.caption.weight(.bold))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 18)
            .background(isHeld ? IntercomTheme.preview : IntercomTheme.bg)
            .foregroundStyle(isHeld ? Color.black : IntercomTheme.text)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntercomTheme.line, lineWidth: isHeld ? 0 : 1))
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        if !isHeld { onHoldChange(true) }
                    }
                    .onEnded { _ in
                        onHoldChange(false)
                    }
            )
    }
}

struct CaptionPanel: View {
    @EnvironmentObject private var controller: IntercomController
    var showSizeControls: Bool = false
    var fillHeight: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("자막")
                    .font(.subheadline.weight(.semibold))
                Spacer()
                if showSizeControls {
                    HStack(spacing: 4) {
                        ForEach(CaptionSize.allCases) { size in
                            Button(size.label) { controller.captionSize = size }
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 5)
                                .background(controller.captionSize == size ? IntercomTheme.accent : IntercomTheme.bg)
                                .foregroundStyle(controller.captionSize == size ? Color.white : IntercomTheme.muted)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                    }
                }
            }

            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    // 최신 자막이 위
                    if !controller.interimCaption.isEmpty {
                        Text("나: \(controller.interimCaption)")
                            .font(.system(size: controller.captionSize.fontSize).italic())
                            .foregroundStyle(Color.cyan.opacity(0.9))
                    }
                    ForEach(controller.captions.filter(\.interim)) { line in
                        Text("\(line.nickname): \(line.text)")
                            .font(.system(size: controller.captionSize.fontSize).italic())
                            .foregroundStyle(IntercomTheme.muted)
                    }
                    ForEach(Array(controller.captions.filter { !$0.interim }.suffix(30).reversed())) { line in
                        Text("\(line.nickname): \(line.text)")
                            .font(.system(size: controller.captionSize.fontSize))
                            .foregroundStyle(IntercomTheme.text)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxHeight: fillHeight ? .infinity : 140)

            if controller.speech.requiresTextFallback {
                HStack {
                    TextField("음성 인식 미지원 — 텍스트 자막", text: $controller.textCaptionDraft)
                        .padding(10)
                        .background(IntercomTheme.bg)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    Button("전송") { controller.sendTextCaption() }
                        .buttonStyle(SecondaryButtonStyle())
                }
            } else {
                Text("PTT·핸즈프리 송신 중에만 음성 자막(ko-KR)")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            }
        }
        .padding(12)
        .frame(maxHeight: fillHeight ? .infinity : nil)
        .background(IntercomTheme.panel.opacity(0.9))
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(IntercomTheme.line, lineWidth: 1))
    }
}
