import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

struct ParticipantSheet: View {
    @EnvironmentObject private var controller: IntercomController
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if let room = controller.room, let selfPeer = controller.selfPeer {
                    ForEach(room.participants) { peer in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(peer.peerId == selfPeer.peerId ? "\(peer.nickname) (나)" : peer.nickname)
                                        .font(.headline)
                                    HStack {
                                        RoleBadge(role: peer.role)
                                        Text(peer.channel.rawValue)
                                            .font(.caption)
                                            .foregroundStyle(IntercomTheme.muted)
                                        if peer.isHost {
                                            Text("호스트")
                                                .font(.caption2.weight(.bold))
                                                .foregroundStyle(IntercomTheme.accent)
                                        }
                                        if peer.muted {
                                            Text("뮤트")
                                                .font(.caption2)
                                                .foregroundStyle(IntercomTheme.danger)
                                        }
                                    }
                                }
                                Spacer()
                                if peer.peerId != selfPeer.peerId,
                                   let badge = controller.webrtc.peerBadges[peer.peerId] {
                                    ConnectionBadgeView(badge: badge)
                                }
                            }

                            if peer.peerId != selfPeer.peerId {
                                HStack {
                                    Text("볼륨")
                                        .font(.caption)
                                        .foregroundStyle(IntercomTheme.muted)
                                    Slider(
                                        value: Binding(
                                            get: { Double(controller.volumes[peer.peerId] ?? 1) },
                                            set: { controller.setVolume(peerId: peer.peerId, volume: Float($0)) }
                                        ),
                                        in: 0...1
                                    )
                                    Text("\(Int((controller.volumes[peer.peerId] ?? 1) * 100))")
                                        .font(.caption.monospacedDigit())
                                        .frame(width: 36, alignment: .trailing)
                                }
                                Toggle(
                                    "뮤트",
                                    isOn: Binding(
                                        get: { controller.remoteMuted[peer.peerId] ?? false },
                                        set: { controller.setPeerMuted(peerId: peer.peerId, muted: $0) }
                                    )
                                )
                                .tint(IntercomTheme.danger)

                                Button("CALL") {
                                    controller.callPeer(peer.peerId)
                                }
                                .font(.subheadline.weight(.bold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 10)
                                .background(IntercomTheme.danger.opacity(0.9))
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                            }
                        }
                        .padding(.vertical, 6)
                        .listRowBackground(
                            RoundedRectangle(cornerRadius: 12)
                                .fill(IntercomTheme.panel)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12)
                                        .stroke(
                                            controller.callFlashPeerId == peer.peerId
                                                ? IntercomTheme.danger
                                                : tallyStroke(peer.tally),
                                            lineWidth: controller.callFlashPeerId == peer.peerId ? 3 : (peer.tally == .none ? 0 : 2)
                                        )
                                )
                        )
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(IntercomTheme.bg)
            .navigationTitle("참가자")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func tallyStroke(_ tally: TallyState) -> Color {
        switch tally {
        case .none: return .clear
        case .preview: return IntercomTheme.preview
        case .program: return IntercomTheme.program
        }
    }
}

struct TallySheet: View {
    @EnvironmentObject private var controller: IntercomController
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                let cameras = controller.room?.participants.filter { $0.role.isTallyTarget } ?? []
                if cameras.isEmpty {
                    Text("영상 역할 참가자가 없습니다.")
                        .foregroundStyle(IntercomTheme.muted)
                } else {
                    ForEach(cameras) { peer in
                        VStack(alignment: .leading, spacing: 10) {
                            Text(peer.nickname)
                                .font(.headline)
                            HStack {
                                ForEach([TallyState.none, .preview, .program], id: \.rawValue) { tally in
                                    Button(tally == .none ? "OFF" : (tally == .preview ? "PVW" : "PGM")) {
                                        controller.setTally(targetPeerId: peer.peerId, tally: tally)
                                    }
                                    .font(.caption.weight(.bold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 10)
                                    .background(peer.tally == tally ? activeColor(tally) : IntercomTheme.bg)
                                    .foregroundStyle(peer.tally == tally ? Color.white : IntercomTheme.muted)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                                }
                            }
                        }
                        .listRowBackground(IntercomTheme.panel)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(IntercomTheme.bg)
            .navigationTitle("탈리 패널")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func activeColor(_ tally: TallyState) -> Color {
        switch tally {
        case .none: return IntercomTheme.line
        case .preview: return IntercomTheme.preview
        case .program: return IntercomTheme.program
        }
    }
}

struct QRInviteSheet: View {
    let inviteSecret: String
    let signalingURL: String
    @Environment(\.dismiss) private var dismiss
    @State private var shareItems: [Any] = []
    @State private var showShare = false

    private var inviteURL: String {
        InviteLink.shareURL(signalingURL: signalingURL, inviteSecret: inviteSecret)
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                Text("스캔하면 바로 입장 준비가 됩니다. QR을 못 쓰면 비밀번호만 알려 주세요.")
                    .font(.subheadline)
                    .foregroundStyle(IntercomTheme.muted)
                    .multilineTextAlignment(.center)
                if !inviteSecret.isEmpty {
                    Text(inviteSecret)
                        .font(.title.monospaced())
                        .foregroundStyle(IntercomTheme.text)
                }
                if let image = QRCodeImage.make(from: inviteURL) {
                    Image(uiImage: image)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 240, height: 240)
                        .padding(12)
                        .background(Color.white)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                }
                Button("문자로 보내기") {
                    shareItems = ["스마트인터컴 입장 링크\n\(inviteURL)"]
                    showShare = true
                }
                .buttonStyle(SecondaryButtonStyle())
                Button("비밀번호 복사") {
                    UIPasteboard.general.string = inviteSecret
                }
                .buttonStyle(SecondaryButtonStyle())
                Spacer()
            }
            .padding()
            .background(IntercomTheme.bg.ignoresSafeArea())
            .navigationTitle("QR 초대")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
            .sheet(isPresented: $showShare) {
                ActivityShareView(items: shareItems)
            }
        }
        .preferredColorScheme(.dark)
    }
}

private struct ActivityShareView: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
