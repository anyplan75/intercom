import SwiftUI

struct RoomView: View {
    @EnvironmentObject private var controller: IntercomController
    @State private var showParticipants = false
    @State private var showQR = false
    @State private var showTally = false
    @State private var showMore = false
    @State private var showStageMonitor = false

    var body: some View {
        GeometryReader { geo in
            VStack(spacing: 10) {
                header
                if let room = controller.room, let selfPeer = controller.selfPeer {
                    if room.allCallActive {
                        AllCallBanner(
                            active: true,
                            canControl: selfPeer.role.canControlAllCall,
                            onStart: { controller.startAllCall() },
                            onStop: { controller.stopAllCall() }
                        )
                    }
                    ChannelTabs(active: selfPeer.channel) { controller.setChannel($0) }
                    transmitCardEssential

                    if showMore {
                        ScrollView {
                            morePanel(selfPeer: selfPeer, room: room)
                        }
                        .frame(maxHeight: .infinity)
                    } else {
                        CaptionPanel(showSizeControls: false, fillHeight: true)
                            .frame(minHeight: geo.size.height * 0.42, maxHeight: .infinity)
                        MacroBar(role: selfPeer.role, onSend: { controller.sendMacro($0) }, compact: true)
                    }
                }
            }
            .padding(12)
            .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
        }
        .background(tallyBackground.ignoresSafeArea())
        .sheet(isPresented: $showParticipants) {
            ParticipantSheet()
                .environmentObject(controller)
        }
        .sheet(isPresented: $showQR) {
            QRInviteSheet(
                inviteSecret: controller.inviteSecret,
                signalingURL: UserDefaults.standard.string(forKey: "intercom.signalingURL")
                    ?? (Bundle.main.object(forInfoDictionaryKey: "INTERCOM_SIGNALING_URL") as? String)
                    ?? ""
            )
        }
        .onAppear {
            if controller.isHostSession, !controller.inviteSecret.isEmpty {
                showQR = true
            }
        }
        .sheet(isPresented: $showTally) {
            TallySheet()
                .environmentObject(controller)
        }
        .fullScreenCover(isPresented: $showStageMonitor) {
            StageMonitorView(onClose: { showStageMonitor = false })
                .environmentObject(controller)
        }
    }

    private var header: some View {
        HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 2) {
                Text("\(controller.selfPeer?.nickname ?? "") · \(controller.selfPeer?.role.label ?? "")")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Text(controller.isHostSession ? "총괄 세션" : "연결됨")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            }
            Spacer()
            ConnectionBadgeView(badge: controller.webrtc.overallBadge)
            Button("모니터") { showStageMonitor = true }
                .buttonStyle(SecondaryButtonStyle())
            Button(showMore ? "닫기" : "기타") { showMore.toggle() }
                .buttonStyle(SecondaryButtonStyle())
            Button("나가기") { controller.leave() }
                .buttonStyle(SecondaryButtonStyle())
        }
        .padding(10)
        .background(IntercomTheme.panel.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(IntercomTheme.line, lineWidth: 1))
    }

    /// 기본 화면: 레벨 + PTT·핸즈프리·뮤트만
    private var transmitCardEssential: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(transmitLabel)
                    .font(.caption)
                    .foregroundStyle(IntercomTheme.muted)
                Spacer()
            }
            LevelMeterView(level: controller.muted ? 0 : CGFloat(controller.webrtc.micLevel))
            HStack(spacing: 8) {
                PTTButton(isHeld: controller.pttHeld) { held in
                    controller.setPttHeld(held)
                }
                Button(controller.handsFree ? "핸즈프리 ON" : "핸즈프리") {
                    controller.setHandsFree(!controller.handsFree)
                }
                .buttonStyle(ToggleButtonStyle(active: controller.handsFree))
                Button(controller.muted ? "뮤트 ON" : "뮤트") {
                    controller.setMuted(!controller.muted)
                }
                .buttonStyle(ToggleButtonStyle(active: controller.muted, danger: true))
            }
        }
        .padding(10)
        .background(IntercomTheme.panel.opacity(0.9))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(IntercomTheme.line, lineWidth: 1))
    }

    @ViewBuilder
    private func morePanel(selfPeer: RoomParticipant, room: RoomState) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 8) {
                Text("설정")
                    .font(.subheadline.weight(.semibold))
                Button(controller.listenMuted ? "소리 끔(자막만) ON" : "소리 끔(자막만)") {
                    controller.setListenMuted(!controller.listenMuted)
                }
                .buttonStyle(ToggleButtonStyle(active: controller.listenMuted))
                Text("원격 재생만 끕니다. 자막·상용구·내 송신은 그대로입니다.")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
                HStack(spacing: 4) {
                    Text("자막 크기")
                        .font(.caption)
                        .foregroundStyle(IntercomTheme.muted)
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
            .padding(12)
            .background(IntercomTheme.panel.opacity(0.9))
            .clipShape(RoundedRectangle(cornerRadius: 14))

            if selfPeer.role == .lead {
                connectionToggles
            }

            if selfPeer.role.canControlAllCall {
                AllCallBanner(
                    active: room.allCallActive,
                    canControl: true,
                    onStart: { controller.startAllCall() },
                    onStop: { controller.stopAllCall() }
                )
            }

            HStack(spacing: 8) {
                Button("참가자 \(room.participants.count)") { showParticipants = true }
                    .buttonStyle(SecondaryButtonStyle())
                Button("QR 초대") { showQR = true }
                    .buttonStyle(SecondaryButtonStyle())
                if selfPeer.role.canControlTally {
                    Button("탈리") { showTally = true }
                        .buttonStyle(SecondaryButtonStyle())
                }
            }

            Text(controller.audio.routeLabel)
                .font(.caption2)
                .foregroundStyle(IntercomTheme.muted)
        }
    }

    private var connectionToggles: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("연결 온오프")
                .font(.subheadline.weight(.semibold))
            Text("끄면 해당 연결이 스마트컴에 붙지 않습니다. 총괄만 바꿉니다.")
                .font(.caption2)
                .foregroundStyle(IntercomTheme.muted)
            ForEach(Array(ConnectionFlags.options.enumerated()), id: \.offset) { _, opt in
                let on = controller.connections[keyPath: opt.flag]
                Button("\(opt.label) \(on ? "켜짐" : "꺼짐")") {
                    controller.setConnection(opt.flag, on: !on)
                }
                .buttonStyle(ToggleButtonStyle(active: on))
                .disabled(controller.connectionsBusy)
            }
        }
        .padding(12)
        .background(IntercomTheme.panel.opacity(0.9))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var transmitLabel: String {
        if controller.muted { return "전체 뮤트" }
        if controller.handsFree { return "핸즈프리" }
        if controller.pttHeld { return "PTT ON" }
        return "대화 대기"
    }

    private var tallyBackground: Color {
        switch controller.selfPeer?.tally {
        case .preview: return IntercomTheme.preview.opacity(0.08)
        case .program: return IntercomTheme.program.opacity(0.10)
        default: return IntercomTheme.bg
        }
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(IntercomTheme.bg)
            .foregroundStyle(IntercomTheme.text)
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(IntercomTheme.line, lineWidth: 1))
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

struct ToggleButtonStyle: ButtonStyle {
    var active: Bool
    var danger: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.caption.weight(.semibold))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(active ? (danger ? IntercomTheme.danger : IntercomTheme.accent) : IntercomTheme.bg)
            .foregroundStyle(active ? Color.white : IntercomTheme.text)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntercomTheme.line, lineWidth: active ? 0 : 1))
            .opacity(configuration.isPressed ? 0.85 : 1)
    }
}
