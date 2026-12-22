import SwiftUI

/// 전체 화면 스테이지 모니터 — 자막 초대형 (항상 최신 확정/임시 문장)
struct StageMonitorView: View {
    @EnvironmentObject private var controller: IntercomController
    var onClose: () -> Void

    /// 확정 자막은 오래된 순. 최근 4줄만 하단 목록.
    private var recentFinals: [CaptionLine] {
        Array(controller.captions.filter { !$0.interim }.suffix(4))
    }

    private var latest: (nickname: String, role: IntercomRole, text: String, interim: Bool)? {
        if !controller.interimCaption.isEmpty, let selfPeer = controller.selfPeer {
            return (selfPeer.nickname, selfPeer.role, controller.interimCaption, true)
        }
        if let remote = controller.captions.last(where: { $0.interim }) {
            return (remote.nickname, remote.role, remote.text, true)
        }
        if let line = controller.captions.last(where: { !$0.interim }) {
            return (line.nickname, line.role, line.text, false)
        }
        return nil
    }

    var body: some View {
        ZStack {
            Color(red: 0.02, green: 0.024, blue: 0.03).ignoresSafeArea()
            VStack(spacing: 16) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("STAGE MONITOR")
                            .font(.caption2.weight(.semibold))
                            .tracking(2)
                            .foregroundStyle(.white.opacity(0.5))
                        Text("스테이지 모니터")
                            .font(.footnote)
                            .foregroundStyle(.white.opacity(0.7))
                    }
                    Spacer()
                    Button("모니터 종료", action: onClose)
                        .buttonStyle(SecondaryButtonStyle())
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)

                Spacer()

                if let latest {
                    VStack(spacing: 12) {
                        Text("[\(latest.role.label)] \(latest.nickname)")
                            .font(.title3.weight(.bold))
                            .foregroundStyle(Color(hexString: latest.role.badgeColorHex).opacity(0.85))
                        Text(latest.text)
                            .font(.system(size: 42, weight: .semibold))
                            .multilineTextAlignment(.center)
                            .foregroundStyle(Color(hexString: latest.role.badgeColorHex))
                            .italic(latest.interim)
                            .padding(.horizontal, 20)
                    }
                } else {
                    Text("자막 대기 중")
                        .font(.title2)
                        .foregroundStyle(.white.opacity(0.4))
                }

                Spacer()

                VStack(alignment: .leading, spacing: 6) {
                    ForEach(recentFinals) { line in
                        Text("[\(line.role.label)] \(line.nickname): \(line.text)")
                            .font(.body.weight(.medium))
                            .foregroundStyle(Color(hexString: line.role.badgeColorHex))
                            .lineLimit(2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
            }
        }
    }
}
