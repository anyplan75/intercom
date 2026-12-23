import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
import AVFoundation
import UniformTypeIdentifiers

/// 맥 Catalyst 전용 3단 관제 콘솔. iPhone RoomView·세션 로직은 그대로 둔다.
struct MacConsoleView: View {
    @EnvironmentObject private var controller: IntercomController

    @State private var staffFilter: ChannelId? = nil
    @State private var captionFilter: CaptionFilter = .all
    /// 자막이 처음 보일 때의 채널. 나중에 탭을 바꿔도 지난 자막의 채널 표시는 유지한다.
    @State private var captionChannels: [String: ChannelId] = [:]
    @State private var pinnedCaptionId: String?
    @State private var autoScroll = true
    @State private var showMore = false
    @State private var macros: [String] = []
    @State private var macroColors: [String: String] = [:]
    @State private var editingMacros = false
    @State private var coloringMacro: String?
    @State private var draggingMacro: String?
    @State private var showQR = false
    @State private var showStageMonitor = false
    @State private var showParticipants = false
    @State private var cue: CueState?
    @State private var ackPeerIds: Set<String> = []
    @State private var recording = false
    @State private var recordStarted: Date?
    @State private var recordTick = Date()
    @State private var channelRecording: ChannelId?
    @State private var statusNote: String?
    @State private var rttMs: Int?
    @State private var recorder: AVAudioRecorder?
    @State private var recordURL: URL?

    private let bg = Color(hex: 0x0B0E14)
    private let card = Color(hex: 0x131722)
    private let line = Color.white.opacity(0.12)

    var body: some View {
        VStack(spacing: 0) {
            topBar
            channelTabs
            Divider().overlay(line)
            HStack(alignment: .top, spacing: 10) {
                leftColumn
                    .frame(width: 260)
                centerColumn
                    .frame(maxWidth: .infinity)
                rightColumn
                    .frame(width: 300)
            }
            .padding(10)
        }
        .background(bg.ignoresSafeArea())
        .preferredColorScheme(.dark)
        .sheet(isPresented: $showQR) {
            QRInviteSheet(
                inviteSecret: controller.inviteSecret,
                signalingURL: UserDefaults.standard.string(forKey: "intercom.signalingURL")
                    ?? (Bundle.main.object(forInfoDictionaryKey: "INTERCOM_SIGNALING_URL") as? String)
                    ?? ""
            )
        }
        .sheet(isPresented: $showParticipants) {
            ParticipantSheet().environmentObject(controller)
        }
        .fullScreenCover(isPresented: $showStageMonitor) {
            StageMonitorView(onClose: { showStageMonitor = false })
                .environmentObject(controller)
        }
        .onAppear {
            if controller.isHostSession, !controller.inviteSecret.isEmpty {
                showQR = true
            }
            rememberCaptionChannels()
            reloadMacros()
            pingRtt()
        }
        .onChange(of: controller.selfPeer?.channel) { _ in
            reloadMacros()
        }
        .confirmationDialog("상용구 색", isPresented: Binding(
            get: { coloringMacro != nil },
            set: { if !$0 { coloringMacro = nil } }
        ), titleVisibility: .visible) {
            ForEach(MacroPaint.choices, id: \.id) { choice in
                Button(choice.label) {
                    if let item = coloringMacro {
                        setMacroColor(item, choice.id)
                    }
                    coloringMacro = nil
                }
            }
            Button("취소", role: .cancel) { coloringMacro = nil }
        }
        .onChange(of: controller.captions.count) { _ in
            rememberCaptionChannels()
        }
        .onReceive(Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()) { now in
            recordTick = now
        }
        .onReceive(Timer.publish(every: 4, on: .main, in: .common).autoconnect()) { _ in
            pingRtt()
        }
        .background(SpacePttCatcher(
            onDown: { controller.setPttHeld(true) },
            onUp: { controller.setPttHeld(false) }
        ))
    }

    // MARK: - Top 48px

    private var topBar: some View {
        HStack(spacing: 12) {
            HStack(spacing: 8) {
                Text(controller.selfPeer?.nickname ?? "")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Text(controller.selfPeer?.role.label ?? "")
                    .font(.caption)
                    .foregroundStyle(IntercomTheme.muted)
                    .lineLimit(1)
                Text(controller.selfPeer?.channel.label ?? "")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(IntercomTheme.accent)
                    .lineLimit(1)
                Text("\(controller.room?.participants.count ?? 0)명")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(IntercomTheme.muted)
            }
            Spacer(minLength: 8)
            HStack(spacing: 10) {
                ConnectionBadgeView(badge: controller.webrtc.overallBadge)
                Text(rttLabel)
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(IntercomTheme.muted)
                Button("재연결") {
                    controller.webrtc.markReconnecting()
                    controller.webrtc.restartAllConnections()
                }
                .buttonStyle(.plain)
                .font(.caption.weight(.semibold))
                Text(controller.muted ? "마이크 꺼짐" : "마이크")
                    .font(.caption)
                    .foregroundStyle(controller.muted ? IntercomTheme.danger : IntercomTheme.preview)
                Text(controller.listenMuted ? "스피커 꺼짐" : "스피커")
                    .font(.caption)
                    .foregroundStyle(controller.listenMuted ? IntercomTheme.danger : IntercomTheme.preview)
                LevelMeterView(level: CGFloat(controller.muted ? 0 : controller.webrtc.micLevel))
                    .frame(width: 72)
            }
            Spacer(minLength: 8)
            HStack(spacing: 6) {
                consoleButton("QR 초대") { showQR = true }
                consoleButton("모니터") { showStageMonitor = true }
                consoleButton(showMore ? "닫기" : "설정") { showMore.toggle() }
                consoleButton("나가기") { controller.leave() }
            }
        }
        .padding(.horizontal, 12)
        .frame(height: 48)
        .background(card)
    }

    /// 영상·음향 등 채널 탭. 누르면 내 채널이 바로 바뀐다.
    private var channelTabs: some View {
        HStack(spacing: 6) {
            ForEach(ChannelId.allCases) { channel in
                let on = controller.selfPeer?.channel == channel
                Button {
                    controller.setChannel(channel)
                } label: {
                    Text(channel.label)
                        .font(.subheadline.weight(.bold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(on ? IntercomTheme.accent : bg)
                        .foregroundStyle(on ? Color.white : IntercomTheme.muted)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(card)
    }

    // MARK: - Left staff

    private var leftColumn: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("채널 스태프")
                .font(.caption.weight(.semibold))
                .foregroundStyle(IntercomTheme.muted)
            Text("아래는 목록 필터입니다. 내 채널은 위 탭에서 바꿉니다.")
                .font(.caption2)
                .foregroundStyle(IntercomTheme.muted)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 4) {
                    filterChip("전체", on: staffFilter == nil) { staffFilter = nil }
                    ForEach(ChannelId.allCases) { ch in
                        filterChip(ch.label, on: staffFilter == ch) { staffFilter = ch }
                    }
                }
            }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 8) {
                    ForEach(filteredStaff) { peer in
                        staffRow(peer)
                    }
                }
            }
            qrFooter
        }
        .padding(10)
        .background(card)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(line, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private var filteredStaff: [RoomParticipant] {
        let list = controller.room?.participants ?? []
        guard let staffFilter else { return list }
        return list.filter { $0.channel == staffFilter || $0.channel == .ALL }
    }

    private func staffRow(_ peer: RoomParticipant) -> some View {
        let speaking = isSpeaking(peer)
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                Circle()
                    .fill(speaking ? IntercomTheme.preview : IntercomTheme.muted.opacity(0.4))
                    .frame(width: 8, height: 8)
                Text(peer.peerId == controller.selfPeer?.peerId ? "\(peer.nickname) (나)" : peer.nickname)
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
                Spacer()
                Text(peer.channel.label)
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            }
            HStack {
                if let badge = controller.webrtc.peerBadges[peer.peerId] {
                    ConnectionBadgeView(badge: badge)
                } else {
                    Text(peer.peerId == controller.selfPeer?.peerId ? "나" : "연결")
                        .font(.caption2)
                        .foregroundStyle(IntercomTheme.muted)
                }
                Text(rttLabel)
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(IntercomTheme.muted)
                Spacer()
            }
            if peer.peerId != controller.selfPeer?.peerId {
                HStack {
                    Button(controller.remoteMuted[peer.peerId] == true ? "뮤트 ON" : "뮤트") {
                        controller.setPeerMuted(peerId: peer.peerId, muted: !(controller.remoteMuted[peer.peerId] ?? false))
                    }
                    .font(.caption2.weight(.semibold))
                    .buttonStyle(.plain)
                    Slider(
                        value: Binding(
                            get: { Double(controller.volumes[peer.peerId] ?? 1) },
                            set: { controller.setVolume(peerId: peer.peerId, volume: Float($0)) }
                        ),
                        in: 0...1
                    )
                    Button("호출") { controller.callPeer(peer.peerId) }
                        .font(.caption2.weight(.bold))
                        .buttonStyle(.plain)
                        .foregroundStyle(IntercomTheme.danger)
                }
            }
        }
        .padding(8)
        .background(speaking ? IntercomTheme.preview.opacity(0.12) : bg)
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(controller.callFlashPeerId == peer.peerId ? IntercomTheme.danger : line, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private var qrFooter: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !controller.inviteSecret.isEmpty {
                Text(controller.inviteSecret)
                    .font(.caption.monospaced())
                HStack {
                    Button("QR 확대") { showQR = true }
                    Button("링크 복사") { copyInviteLink() }
                }
                .font(.caption.weight(.semibold))
                .buttonStyle(.plain)
            } else {
                Text("초대 비밀번호는 총괄 세션에서 표시됩니다")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            }
        }
    }

    // MARK: - Center matrix + captions

    private var centerColumn: some View {
        VStack(spacing: 8) {
            channelMatrix
            transmitRow
            captionLog
            if showMore { moreStrip }
        }
    }

    private var channelMatrix: some View {
        HStack(alignment: .top, spacing: 6) {
            ForEach(ChannelId.allCases) { channel in
                channelCell(channel)
            }
        }
    }

    private func channelCell(_ channel: ChannelId) -> some View {
        let members = (controller.room?.participants ?? []).filter {
            channel == .ALL ? true : ($0.channel == channel || $0.channel == .ALL)
        }
        let speakers = members.filter(isSpeaking)
        let active = controller.selfPeer?.channel == channel
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(channel.label)
                    .font(.caption.weight(.bold))
                Spacer()
                Text("\(members.count)")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(IntercomTheme.muted)
            }
            Text(speakers.first.map(\.nickname) ?? "대기")
                .font(.caption2)
                .foregroundStyle(speakers.isEmpty ? IntercomTheme.muted : IntercomTheme.preview)
                .lineLimit(1)
            LevelMeterView(level: CGFloat(channelLevel(members)))
            HStack(spacing: 4) {
                miniToggle("듣기", on: active) { controller.setChannel(channel) }
                miniToggle("말하기", on: active && (controller.handsFree || controller.pttHeld)) {
                    controller.setChannel(channel)
                    if !controller.handsFree { controller.setHandsFree(true) }
                }
            }
            Slider(
                value: Binding(
                    get: { Double(channelVolume(members)) },
                    set: { setChannelVolume(members, volume: Float($0)) }
                ),
                in: 0...1
            )
            Button(channelRecording == channel ? "녹음 중" : "채널 녹음") {
                toggleChannelRecord(channel)
            }
            .font(.caption2.weight(.semibold))
            .buttonStyle(.plain)
            .foregroundStyle(channelRecording == channel ? IntercomTheme.danger : IntercomTheme.text)
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(active ? IntercomTheme.accent.opacity(0.18) : card)
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(active ? IntercomTheme.accent : line, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .contentShape(Rectangle())
        .onTapGesture { controller.setChannel(channel) }
    }

    private var transmitRow: some View {
        HStack(spacing: 8) {
            PTTButton(isHeld: controller.pttHeld) { controller.setPttHeld($0) }
            Button(controller.handsFree ? "핸즈프리 ON" : "핸즈프리") {
                controller.setHandsFree(!controller.handsFree)
            }
            .buttonStyle(ToggleButtonStyle(active: controller.handsFree))
            Button(controller.muted ? "전체 뮤트 ON" : "전체 뮤트") {
                controller.setMuted(!controller.muted)
            }
            .buttonStyle(ToggleButtonStyle(active: controller.muted, danger: true))
            Button(recording ? "녹음 저장 \(elapsedLabel)" : "전체 녹음") {
                toggleFullRecord()
            }
            .buttonStyle(ToggleButtonStyle(active: recording, danger: true))
        }
        .padding(8)
        .background(card)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(line, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private var captionLog: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("자막 로그")
                    .font(.caption.weight(.semibold))
                Spacer()
                filterChip("전체", on: captionFilter == .all) { captionFilter = .all }
                filterChip("내 채널", on: captionFilter == .mine) { captionFilter = .mine }
                filterChip("지시", on: captionFilter == .cue) { captionFilter = .cue }
                Toggle("자동스크롤", isOn: $autoScroll)
                    .font(.caption2)
                    .toggleStyle(.switch)
                    .frame(width: 120)
                Button("Pin 해제") { pinnedCaptionId = nil }
                    .font(.caption2)
                    .buttonStyle(.plain)
                    .disabled(pinnedCaptionId == nil)
                Button(".txt 내보내기") { exportCaptions() }
                    .font(.caption2.weight(.semibold))
                    .buttonStyle(.plain)
            }
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 4) {
                        // 위=오래된 것, 아래=최신
                        ForEach(visibleCaptions) { line in
                            captionRow(
                                id: line.id,
                                at: parseDate(line.at),
                                channel: captionChannels[line.id] ?? channelFor(peerId: line.fromPeerId),
                                speaker: line.nickname,
                                text: line.text,
                                interim: line.interim
                            )
                            .id(line.id)
                            .onTapGesture { pinnedCaptionId = line.id }
                        }
                        ForEach(controller.captions.filter(\.interim)) { line in
                            let channel = captionChannels[line.id] ?? channelFor(peerId: line.fromPeerId)
                            if captionVisible(channel) {
                                captionRow(
                                    id: line.id,
                                    at: parseDate(line.at),
                                    channel: channel,
                                    speaker: line.nickname,
                                    text: line.text,
                                    interim: true
                                )
                                .id(line.id)
                            }
                        }
                        if !controller.interimCaption.isEmpty,
                           captionVisible(controller.selfPeer?.channel ?? .ALL) {
                            captionRow(
                                id: "interim",
                                at: Date(),
                                channel: controller.selfPeer?.channel ?? .ALL,
                                speaker: "나",
                                text: controller.interimCaption,
                                interim: true
                            )
                            .id("interim")
                        }
                        Color.clear.frame(height: 1).id("caption-bottom")
                    }
                }
                .onChange(of: controller.captions.count) { _ in
                    guard autoScroll, pinnedCaptionId == nil else { return }
                    proxy.scrollTo("caption-bottom", anchor: .bottom)
                }
                .onChange(of: controller.interimCaption) { _ in
                    guard autoScroll, pinnedCaptionId == nil else { return }
                    proxy.scrollTo("caption-bottom", anchor: .bottom)
                }
            }
            HStack(spacing: 8) {
                TextField("메시지 입력", text: $controller.textCaptionDraft)
                    .textFieldStyle(.roundedBorder)
                    .onSubmit { controller.sendTextCaption() }
                Button("전송") { controller.sendTextCaption() }
                    .font(.caption.weight(.semibold))
                    .buttonStyle(.borderedProminent)
                    .disabled(controller.textCaptionDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(10)
        .frame(maxHeight: .infinity)
        .background(card)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(line, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private var visibleCaptions: [CaptionLine] {
        // 오래된 → 최신 (reverse 없음)
        let finals = controller.captions.filter { !$0.interim }
        return finals.filter { line in
            if let pinnedCaptionId, line.id != pinnedCaptionId { return false }
            let ch = captionChannels[line.id] ?? channelFor(peerId: line.fromPeerId)
            guard captionVisible(ch) else { return false }
            switch captionFilter {
            case .all, .mine: return true
            case .cue:
                return isCueText(line.text)
            }
        }
    }

    /// 전체 탭은 모든 자막, 다른 탭은 그 탭 그룹 자막만 본다.
    private func captionVisible(_ channel: ChannelId) -> Bool {
        let tab = controller.selfPeer?.channel ?? .ALL
        return tab == .ALL || channel == tab
    }

    private func captionRow(
        id: String,
        at: Date,
        channel: ChannelId,
        speaker: String,
        text: String,
        interim: Bool
    ) -> some View {
        HStack(alignment: .top, spacing: 6) {
            Text(timeLabel(at))
                .font(.caption.monospacedDigit())
                .foregroundStyle(IntercomTheme.muted)
            Text("[\(channel.label)]")
                .font(.caption.weight(.semibold))
                .foregroundStyle(IntercomTheme.accent)
            Text("\(speaker):")
                .font(.caption.weight(.semibold))
            Text(text)
                .font(.caption)
                .italic(interim)
            Spacer(minLength: 0)
            if pinnedCaptionId == id {
                Text("PIN")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(IntercomTheme.preview)
            }
        }
    }

    private var moreStrip: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Button(controller.listenMuted ? "소리 끔 ON" : "소리 끔(자막만)") {
                    controller.setListenMuted(!controller.listenMuted)
                }
                .buttonStyle(.plain)
                Button("참가자") { showParticipants = true }
                    .buttonStyle(.plain)
                if let note = statusNote {
                    Text(note)
                        .font(.caption2)
                        .foregroundStyle(IntercomTheme.muted)
                }
                Spacer()
            }
            .font(.caption)
            .padding(8)
            .background(card)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            if controller.selfPeer?.role == .lead {
                connectionToggles
            }
        }
    }

    private var connectionToggles: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("연결 온오프")
                .font(.caption.weight(.semibold))
            Text("끄면 해당 연결이 스마트컴에 붙지 않습니다. 총괄만 바꿉니다.")
                .font(.caption2)
                .foregroundStyle(IntercomTheme.muted)
            ForEach(Array(ConnectionFlags.options.enumerated()), id: \.offset) { _, opt in
                let on = controller.connections[keyPath: opt.flag]
                Button("\(opt.label) \(on ? "켜짐" : "꺼짐")") {
                    controller.setConnection(opt.flag, on: !on)
                }
                .buttonStyle(.plain)
                .disabled(controller.connectionsBusy)
            }
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(card)
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    // MARK: - Right cues

    private var rightColumn: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("진행 큐")
                .font(.caption.weight(.semibold))
                .foregroundStyle(IntercomTheme.muted)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                cueButton(.standby, color: Color.yellow)
                cueButton(.go, color: IntercomTheme.preview)
                cueButton(.hold, color: Color.orange)
                cueButton(.cut, color: IntercomTheme.danger)
            }
            if let cue {
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(cue.macro.label) · \(elapsed(from: cue.started))")
                        .font(.caption.monospacedDigit().weight(.bold))
                    Text("ACK \(ackPeerIds.count)명")
                        .font(.caption2)
                        .foregroundStyle(IntercomTheme.muted)
                    Button("내가 ACK") {
                        if let me = controller.selfPeer?.peerId {
                            ackPeerIds.insert(me)
                        }
                    }
                    .font(.caption.weight(.semibold))
                    .buttonStyle(.plain)
                }
                .padding(8)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(cue.color.opacity(0.18))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(cue.color, lineWidth: 1))
            }
            Button(controller.room?.allCallActive == true ? "긴급 전체호출 종료" : "긴급 전체호출") {
                if controller.room?.allCallActive == true {
                    controller.stopAllCall()
                } else if controller.selfPeer?.role.canControlAllCall == true {
                    controller.startAllCall()
                } else {
                    controller.sendTextCaptionQuick("전체 주목")
                }
            }
            .font(.subheadline.weight(.bold))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .background(IntercomTheme.danger)
            .foregroundStyle(.white)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .buttonStyle(.plain)

            HStack {
                Text(macroTitle)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(IntercomTheme.muted)
                Spacer()
                Button(editingMacros ? "편집 끝" : "편집") { editingMacros.toggle() }
                    .font(.caption.weight(.semibold))
                    .buttonStyle(.plain)
            }
            if editingMacros {
                Text("끌어서 순서, 눌러서 색")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
            }
            GeometryReader { geo in
                let columns = macros.count <= 3 ? 1 : 2
                let rows = max(1, Int(ceil(Double(max(macros.count, 1)) / Double(columns))))
                let gap: CGFloat = 8
                let height = max(44, (geo.size.height - CGFloat(rows - 1) * gap) / CGFloat(rows))
                ScrollView {
                    LazyVGrid(
                        columns: Array(repeating: GridItem(.flexible(), spacing: gap), count: columns),
                        spacing: gap
                    ) {
                        ForEach(macros, id: \.self) { item in
                            macMacroButton(item, height: min(height, 96))
                        }
                    }
                }
            }
            .frame(maxHeight: .infinity)
            deviceFooter
        }
        .padding(10)
        .background(card)
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(line, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private var deviceFooter: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(controller.audio.routeLabel)
                .font(.caption)
            HStack {
                Text("입력")
                    .font(.caption2)
                    .foregroundStyle(IntercomTheme.muted)
                LevelMeterView(level: CGFloat(controller.muted ? 0 : controller.webrtc.micLevel))
            }
            HStack {
                Text("RTT \(rttLabel)")
                    .font(.caption.monospacedDigit())
                Spacer()
                Text(recording ? "녹음 \(elapsedLabel)" : "녹음 대기")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(recording ? IntercomTheme.danger : IntercomTheme.muted)
            }
        }
    }

    // MARK: - helpers

    private var macroTitle: String {
        let channel = controller.selfPeer?.channel ?? .ALL
        return channel == .ALL ? "전체 상용구" : "\(channel.label) 상용구"
    }

    private func reloadMacros() {
        let channel = controller.selfPeer?.channel ?? .ALL
        macros = MacroLayoutStore.load(channel: channel)
        macroColors = MacroLayoutStore.loadColors(channel: channel)
    }

    private func persistMacroOrder() {
        MacroLayoutStore.save(channel: controller.selfPeer?.channel ?? .ALL, items: macros)
    }

    private func setMacroColor(_ item: String, _ color: String) {
        if color == "auto" {
            macroColors.removeValue(forKey: item)
        } else {
            macroColors[item] = color
        }
        MacroLayoutStore.saveColors(channel: controller.selfPeer?.channel ?? .ALL, colors: macroColors)
    }

    private func macMacroButton(_ item: String, height: CGFloat) -> some View {
        let paint = macroColors[item]
        return Button(item) {
            if editingMacros {
                coloringMacro = item
            } else {
                controller.sendTextCaptionQuick(item)
            }
        }
        .font(height >= 60 ? .title3.weight(.bold) : .body.weight(.semibold))
        .lineLimit(2)
        .minimumScaleFactor(0.7)
        .frame(maxWidth: .infinity)
        .frame(height: height)
        .background(MacroPaint.fill(paint))
        .foregroundStyle(MacroPaint.ink(paint))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .buttonStyle(.plain)
        .onDrag {
            draggingMacro = item
            return NSItemProvider(object: item as NSString)
        }
        .onDrop(of: [.text], delegate: MacMacroDropDelegate(
            item: item,
            items: $macros,
            dragging: $draggingMacro,
            onCommit: { persistMacroOrder() }
        ))
        .contextMenu {
            Button("색 바꾸기") { coloringMacro = item }
        }
    }

    private func cueButton(_ macro: MacroId, color: Color) -> some View {
        Button(macro.label) {
            controller.sendMacro(macro)
            cue = CueState(macro: macro, started: Date(), color: color)
            ackPeerIds = []
        }
        .font(.headline.weight(.bold))
        .frame(maxWidth: .infinity, minHeight: 56)
        .background((cue?.macro == macro ? color : color.opacity(0.25)))
        .foregroundStyle(.white)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .buttonStyle(.plain)
    }

   

    private func consoleButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .background(bg)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .buttonStyle(.plain)
    }

    private func filterChip(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(on ? IntercomTheme.accent : bg)
            .foregroundStyle(on ? Color.white : IntercomTheme.muted)
            .clipShape(Capsule())
            .buttonStyle(.plain)
    }

    private func miniToggle(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption2.weight(.bold))
            .padding(.horizontal, 6)
            .padding(.vertical, 4)
            .background(on ? IntercomTheme.accent : bg)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .buttonStyle(.plain)
    }

    private func isSpeaking(_ peer: RoomParticipant) -> Bool {
        if peer.peerId == controller.selfPeer?.peerId {
            return !controller.muted && (controller.handsFree || controller.pttHeld)
        }
        if controller.captions.contains(where: { $0.interim && $0.fromPeerId == peer.peerId }) {
            return true
        }
        return false
    }

    private func channelLevel(_ members: [RoomParticipant]) -> Float {
        if members.contains(where: { $0.peerId == controller.selfPeer?.peerId }) {
            return controller.webrtc.micLevel
        }
        return members.contains(where: isSpeaking) ? 0.6 : 0.05
    }

    private func channelVolume(_ members: [RoomParticipant]) -> Float {
        let remotes = members.filter { $0.peerId != controller.selfPeer?.peerId }
        guard !remotes.isEmpty else { return 1 }
        let sum = remotes.reduce(Float(0)) { $0 + (controller.volumes[$1.peerId] ?? 1) }
        return sum / Float(remotes.count)
    }

    private func setChannelVolume(_ members: [RoomParticipant], volume: Float) {
        for peer in members where peer.peerId != controller.selfPeer?.peerId {
            controller.setVolume(peerId: peer.peerId, volume: volume)
        }
    }

    private func channelFor(peerId: String) -> ChannelId {
        controller.room?.participants.first(where: { $0.peerId == peerId })?.channel ?? .ALL
    }

    private func rememberCaptionChannels() {
        for line in controller.captions where captionChannels[line.id] == nil {
            captionChannels[line.id] = channelFor(peerId: line.fromPeerId)
        }
    }

    private func isCueText(_ text: String) -> Bool {
        ["대기", "고", "홀드", "컷", "준비", "암전", "주목"].contains(where: { text.contains($0) })
    }

    private var rttLabel: String {
        if let rttMs { return "\(rttMs)ms" }
        return "—ms"
    }

    private var elapsedLabel: String {
        guard let recordStarted else { return "00:00" }
        return elapsed(from: recordStarted)
    }

    private func elapsed(from date: Date) -> String {
        let sec = max(0, Int(recordTick.timeIntervalSince(date)))
        return String(format: "%02d:%02d", sec / 60, sec % 60)
    }

    private func timeLabel(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        return "[\(f.string(from: date))]"
    }

    private func parseDate(_ raw: String) -> Date {
        ISO8601DateFormatter().date(from: raw) ?? Date()
    }

    private func copyInviteLink() {
        let signaling = UserDefaults.standard.string(forKey: "intercom.signalingURL")
            ?? (Bundle.main.object(forInfoDictionaryKey: "INTERCOM_SIGNALING_URL") as? String)
            ?? ""
        let url = InviteLink.shareURL(signalingURL: signaling, inviteSecret: controller.inviteSecret)
        UIPasteboard.general.string = url
        statusNote = "입장 링크를 복사했습니다"
    }

    private func exportCaptions() {
        let lines = controller.captions.filter { !$0.interim }.map { line in
            "\(timeLabel(parseDate(line.at))) [\((captionChannels[line.id] ?? channelFor(peerId: line.fromPeerId)).label)] \(line.nickname): \(line.text)"
        }
        let body = lines.joined(separator: "\n")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("intercom-captions.txt")
        try? body.write(to: url, atomically: true, encoding: .utf8)
        UIPasteboard.general.string = body
        statusNote = "자막을 복사했습니다"
    }

    private func toggleFullRecord() {
        if recording {
            stopRecord(save: true)
        } else {
            startRecord(channel: nil)
        }
    }

    private func toggleChannelRecord(_ channel: ChannelId) {
        if channelRecording == channel {
            stopRecord(save: true)
        } else {
            startRecord(channel: channel)
        }
    }

    private func startRecord(channel: ChannelId?) {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("intercom-rec-\(Int(Date().timeIntervalSince1970)).m4a")
        let settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: 44100,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
        ]
        do {
            let rec = try AVAudioRecorder(url: url, settings: settings)
            rec.record()
            recorder = rec
            recordURL = url
            recording = true
            channelRecording = channel
            recordStarted = Date()
            statusNote = channel == nil ? "전체 녹음 중" : "\(channel!.label) 녹음 중"
        } catch {
            recording = true
            channelRecording = channel
            recordStarted = Date()
            statusNote = "오디오 녹음 대신 경과만 기록합니다"
        }
    }

    private func stopRecord(save: Bool) {
        recorder?.stop()
        recorder = nil
        recording = false
        let started = recordStarted
        recordStarted = nil
        let ch = channelRecording
        channelRecording = nil
        guard save else { return }
        if let recordURL, FileManager.default.fileExists(atPath: recordURL.path) {
            let dest = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
                .appendingPathComponent(recordURL.lastPathComponent)
            try? FileManager.default.removeItem(at: dest)
            try? FileManager.default.copyItem(at: recordURL, to: dest)
            statusNote = "녹음을 저장했습니다"
        } else {
            exportCaptions()
            statusNote = "녹음 파일 대신 자막을 저장했습니다"
        }
        if let started {
            controller.sendTextCaptionQuick(
                "[\(ch?.label ?? "전체") 녹음 \(elapsed(from: started))]"
            )
        }
        recordURL = nil
    }

    private func pingRtt() {
        let raw = UserDefaults.standard.string(forKey: "intercom.signalingURL")
            ?? (Bundle.main.object(forInfoDictionaryKey: "INTERCOM_SIGNALING_URL") as? String)
            ?? ""
        let base = raw.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/health") else { return }
        let start = Date()
        URLSession.shared.dataTask(with: url) { _, _, _ in
            let ms = Int(Date().timeIntervalSince(start) * 1000)
            DispatchQueue.main.async { rttMs = ms }
        }.resume()
    }
}

/// 스페이스 PTT — iOS 16 / Catalyst 공통
private struct SpacePttCatcher: UIViewControllerRepresentable {
    var onDown: () -> Void
    var onUp: () -> Void

    func makeUIViewController(context: Context) -> SpacePttController {
        let vc = SpacePttController()
        vc.onDown = onDown
        vc.onUp = onUp
        return vc
    }

    func updateUIViewController(_ uiViewController: SpacePttController, context: Context) {
        uiViewController.onDown = onDown
        uiViewController.onUp = onUp
    }
}

private final class SpacePttController: UIViewController {
    var onDown: (() -> Void)?
    var onUp: (() -> Void)?

    override var canBecomeFirstResponder: Bool { true }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        becomeFirstResponder()
    }

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        if presses.contains(where: { $0.key?.charactersIgnoringModifiers == " " }) {
            onDown?()
            return
        }
        super.pressesBegan(presses, with: event)
    }

    override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        if presses.contains(where: { $0.key?.charactersIgnoringModifiers == " " }) {
            onUp?()
            return
        }
        super.pressesEnded(presses, with: event)
    }
}

private enum CaptionFilter {
    case all, mine, cue
}

private struct CueState {
    let macro: MacroId
    let started: Date
    let color: Color
}

private extension IntercomController {
    /// 퀵 메시지·녹음 표시 — 기존 텍스트 자막 경로를 재사용
    func sendTextCaptionQuick(_ text: String) {
        textCaptionDraft = text
        sendTextCaption()
    }
}

private struct MacMacroDropDelegate: DropDelegate {
    let item: String
    @Binding var items: [String]
    @Binding var dragging: String?
    var onCommit: () -> Void

    func dropEntered(info: DropInfo) {
        guard let dragging, dragging != item,
              let from = items.firstIndex(of: dragging),
              let to = items.firstIndex(of: item) else { return }
        items.move(fromOffsets: IndexSet(integer: from), toOffset: to > from ? to + 1 : to)
    }

    func performDrop(info: DropInfo) -> Bool {
        dragging = nil
        onCommit()
        return true
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        DropProposal(operation: .move)
    }
}
