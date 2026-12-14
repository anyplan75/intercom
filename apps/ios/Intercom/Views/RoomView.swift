import SwiftUI

struct RoomView: View {
    @EnvironmentObject private var controller: IntercomController
    @State private var showParticipants = false
    @State private var showQR = false
    @State private var showTally = false

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                header
                if let room = controller.room, let selfPeer = controller.selfPeer {
                    AllCallBanner(
                        active: room.allCallActive,
                        canControl: selfPeer.role.canControlAllCall,
                        onStart: { controller.startAllCall() },
                        onStop: { controller.stopAllCall() }
                    )
                    ChannelTabs(active: selfPeer.channel) { controller.setChannel($0) }
                    transmitCard
                    MacroBar(role: selfPeer.role) { controller.sendMacro($0) }
                    CaptionPanel()
                    if selfPeer.role.canControlTally {
                        Button("탈리 패널") { showTally = true }
                            .buttonStyle(SecondaryButtonStyle())
                    }
                    participantGrid(room: room, selfPeer: selfPeer)
                }
            }
            .padding(12)
        }
        .background(tallyBackground.ignoresSafeArea())
        .sheet(isPresented: $showParticipants) {
            ParticipantSheet()
                .environmentObject(controller)
        }
        .sheet(isPresented: $showQR) {
            if let roomId = controller.room?.roomId {
                QRInviteSheet(roomId: roomId)
            }
        }
        .sheet(isPresented: $showTally) {
            TallySheet()
                .environmentObject(controller)
        }
    }

    private var header: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                Text("ROOM \(controller.room?.roomId ?? "")")
                    .font(.caption)
                    .tracking(1.5)
                    .foregroundStyle(IntercomTheme.muted)
                Text("\(controller.selfPeer?.nickname ?? "") · \(controller.selfPeer?.role.label ?? "")")
                    .font(.title3.weight(.semibold))
                ConnectionBadgeView(badge: controller.webrtc.overallBadge)
                Text(controller.audio.routeLabel)
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 8) {
                Button("참가자 \(controller.room?.participants.count ?? 0)") { showParticipants = true }
                    .buttonStyle(SecondaryButtonStyle())
                Button("QR 초대") { showQR = true }
                    .buttonStyle(SecondaryButtonStyle())
                Button("나가기") { controller.leave() }
                    .buttonStyle(SecondaryButtonStyle())
            }
        }
        .padding(12)
        .background(IntercomTheme.panel.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(IntercomTheme.line, lineWidth: 1))
    }

    private var transmitCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("송신")
                    .font(.subheadline.weight(.semibold))
                Spacer()
                Text(transmitLabel)
                    .font(.caption)
                    .foregroundStyle(IntercomTheme.muted)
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
                Button(controller.muted ? "뮤트 ON" : "전체뮤트") {
                    controller.setMuted(!controller.muted)
                }
                .buttonStyle(ToggleButtonStyle(active: controller.muted, danger: true))
            }
            Button(controller.listenMuted ? "소리 끔(자막만) ON" : "소리 끔(자막만)") {
                controller.setListenMuted(!controller.listenMuted)
            }
            .buttonStyle(ToggleButtonStyle(active: controller.listenMuted))
            Text("원격 재생만 끕니다. 자막·상용구·내 송신은 그대로입니다.")
                .font(.caption2)
                .foregroundStyle(IntercomTheme.muted)
        }
        .padding(12)
        .background(IntercomTheme.panel.opacity(0.9))
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(IntercomTheme.line, lineWidth: 1))
    }

    private var transmitLabel: String {
        if controller.muted { return "전체 뮤트" }
        if controller.handsFree { return "핸즈프리" }
        if controller.pttHeld { return "PTT ON" }
        return "대기"
    }

    private func participantGrid(room: RoomState, selfPeer: RoomParticipant) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("현장 참가자")
                .font(.subheadline.weight(.semibold))
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                ForEach(room.participants) { peer in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(peer.peerId == selfPeer.peerId ? "\(peer.nickname) (나)" : peer.nickname)
                            .font(.subheadline.weight(.medium))
                            .lineLimit(1)
                        HStack(spacing: 6) {
                            RoleBadge(role: peer.role)
                            Text(peer.channel.rawValue)
                                .font(.caption2)
                                .foregroundStyle(IntercomTheme.muted)
                        }
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IntercomTheme.bg)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(tallyStroke(for: peer))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(callFlashColor(for: peer), lineWidth: controller.callFlashPeerId == peer.peerId ? 3 : 0)
                    )
                }
            }
        }
        .padding(12)
        .background(IntercomTheme.panel.opacity(0.7))
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    private var tallyBackground: Color {
        switch controller.selfPeer?.tally {
        case .preview: return IntercomTheme.preview.opacity(0.08)
        case .program: return IntercomTheme.program.opacity(0.10)
        default: return IntercomTheme.bg
        }
    }

    private func tallyStroke(for peer: RoomParticipant) -> some View {
        RoundedRectangle(cornerRadius: 12)
            .stroke(tallyColor(peer.tally), lineWidth: peer.tally == .none ? 1 : 3)
            .foregroundStyle(peer.tally == .none ? IntercomTheme.line : tallyColor(peer.tally))
    }

    private func tallyColor(_ tally: TallyState) -> Color {
        switch tally {
        case .none: return IntercomTheme.line
        case .preview: return IntercomTheme.preview
        case .program: return IntercomTheme.program
        }
    }

    private func callFlashColor(for peer: RoomParticipant) -> Color {
        controller.callFlashPeerId == peer.peerId ? IntercomTheme.danger : .clear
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
