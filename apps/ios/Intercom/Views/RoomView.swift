import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// 아이폰 세로 한 손 UI. 맥 Catalyst 레이아웃·WebRTC·STT·세션은 이 파일에서 바꾸지 않음.
struct RoomView: View {
    @EnvironmentObject private var controller: IntercomController
    @State private var showParticipants = false
    @State private var showQR = false
    @State private var showTally = false
    @State private var showMore = false
    @State private var showStageMonitor = false
    @State private var keepAwake = true
    @State private var touchLocked = false
    @State private var macros: [String] = []
    @State private var macroColors: [String: String] = [:]
    @State private var editingMacros = false
    @State private var coloringMacro: String?
    @State private var draggingMacro: String?
    @State private var ackedIds: Set<String> = []
    @State private var addingMacro = false
    @State private var newMacroDraft = ""
    @State private var lastCueHapticId: String = ""
    /// 자막이 처음 왔을 때의 채널. 나중에 탭을 바꿔도 기록은 그대로 둠.
    @State private var captionChannels: [String: ChannelId] = [:]

    var body: some View {
        ZStack {
            VStack(spacing: 8) {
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
                    channelTabs(selfPeer: selfPeer, room: room)
                    speakerBanner
                    captionList
                    if showMore {
                        morePanel(selfPeer: selfPeer, room: room)
                    } else {
                        macroStrip(channel: selfPeer.channel)
                    }
                    bottomTransmit
                }
            }
            .padding(.horizontal, 10)
            .padding(.top, 6)
            .padding(.bottom, 8)

            if touchLocked {
                touchLockOverlay
            }
        }
        .background(tallyBackground.ignoresSafeArea())
        .overlay(cueBorder)
        .sheet(isPresented: $showParticipants) {
            ParticipantSheet().environmentObject(controller)
        }
        .sheet(isPresented: $showQR) {
            QRInviteSheet(
                inviteSecret: controller.inviteSecret,
                signalingURL: UserDefaults.standard.string(forKey: "intercom.signalingURL")
                    ?? (Bundle.main.object(forInfoDictionaryKey: "INTERCOM_SIGNALING_URL") as? String)
                    ?? ""
            )
        }
        .sheet(isPresented: $showTally) {
            TallySheet().environmentObject(controller)
        }
        .fullScreenCover(isPresented: $showStageMonitor) {
            StageMonitorView(onClose: { showStageMonitor = false })
                .environmentObject(controller)
        }
        .onAppear {
            applyWake()
            reloadMacros()
            if controller.isHostSession, !controller.inviteSecret.isEmpty {
                showQR = true
            }
        }
        .onChange(of: controller.selfPeer?.channel) { _ in
            reloadMacros()
        }
        .onChange(of: controller.pttHeld) { held in
            if held { haptic(.heavy) }
        }
        .onChange(of: controller.handsFree) { on in
            if on { haptic(.light) }
        }
        .onChange(of: controller.captions.map(\.id).joined(separator: ",")) { _ in
            snapshotCaptionChannels()
            hapticLatestCueIfNeeded()
        }
        .onChange(of: controller.room?.allCallActive) { active in
            if active == true { haptic(.heavy) }
        }
        .alert("상용구 추가", isPresented: $addingMacro) {
            TextField("문구", text: $newMacroDraft)
            Button("저장") { addMacro() }
            Button("취소", role: .cancel) { newMacroDraft = "" }
        }
        .confirmationDialog("상용구 색", isPresented: Binding(
            get: { coloringMacro != nil },
            set: { if !$0 { coloringMacro = nil } }
        ), titleVisibility: .visible) {
            ForEach(PhoneMacroPaint.choices, id: \.id) { choice in
                Button(choice.label) {
                    if let item = coloringMacro {
                        setMacroColor(item, choice.id)
                    }
                    coloringMacro = nil
                }
            }
            Button("취소", role: .cancel) { coloringMacro = nil }
        }
    }

    // MARK: - 48px 한 줄 헤더

    private var header: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(connectionDot)
                .frame(width: 8, height: 8)
            Text(controller.selfPeer?.nickname ?? "")
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.55)
                .layoutPriority(3)
            Text(controller.selfPeer?.role.label ?? "")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(IntercomTheme.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(shortBadge)
                .font(.caption2.weight(.bold))
                .foregroundStyle(connectionDot)
                .lineLimit(1)
                .fixedSize()
            Spacer(minLength: 4)
            Button("모니터") { showStageMonitor = true }
                .buttonStyle(HeaderChipButtonStyle())
            Button(showMore ? "닫기" : "설정") { showMore.toggle() }
                .buttonStyle(HeaderChipButtonStyle())
        }
        .padding(.horizontal, 10)
        .frame(height: 48)
        .background(IntercomTheme.panel.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntercomTheme.line, lineWidth: 1))
        .accessibilityElement(children: .contain)
    }

    private var shortBadge: String {
        switch controller.webrtc.overallBadge {
        case .local: return "직통"
        case .relay: return "서버"
        case .reconnecting: return "재연결"
        }
    }

    private var connectionDot: Color {
        switch controller.webrtc.overallBadge {
        case .local: return IntercomTheme.preview
        case .relay: return Color.orange
        case .reconnecting: return IntercomTheme.danger
        }
    }

    // MARK: - 채널 탭 + 인원 배지

    private func channelTabs(selfPeer: RoomParticipant, room: RoomState) -> some View {
        HStack(spacing: 4) {
            ForEach(ChannelId.allCases) { channel in
                let count = memberCount(channel: channel, room: room)
                let on = selfPeer.channel == channel
                Button {
                    controller.setChannel(channel)
                } label: {
                    ZStack(alignment: .topTrailing) {
                        Text(channel.label)
                            .font(.caption.weight(.bold))
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                        Text("\(count)")
                            .font(.system(size: 9, weight: .bold).monospacedDigit())
                            .padding(.horizontal, 4)
                            .padding(.vertical, 1)
                            .background(on ? Color.white.opacity(0.22) : IntercomTheme.accent.opacity(0.85))
                            .foregroundStyle(Color.white)
                            .clipShape(Capsule())
                            .offset(x: -2, y: 2)
                    }
                    .background(on ? IntercomTheme.accent : Color.clear)
                    .foregroundStyle(on ? Color.white : IntercomTheme.muted)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(4)
        .background(IntercomTheme.bg)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntercomTheme.line, lineWidth: 1))
    }

    private func memberCount(channel: ChannelId, room: RoomState) -> Int {
        if channel == .ALL { return room.participants.count }
        return room.participants.filter { $0.channel == channel || $0.channel == .ALL }.count
    }

    // MARK: - 발화자 배너 + 자막

    private var speakerBanner: some View {
        let name = currentSpeakerName
        return HStack(spacing: 8) {
            Circle()
                .fill(name == nil ? IntercomTheme.muted.opacity(0.4) : IntercomTheme.preview)
                .frame(width: 8, height: 8)
            Text(name.map { "대화: \($0)" } ?? "대화 대기")
                .font(.caption.weight(.semibold))
                .lineLimit(1)
            Spacer()
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(IntercomTheme.panel.opacity(0.9))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private var currentSpeakerName: String? {
        if !controller.interimCaption.isEmpty { return "나" }
        if let remote = controller.captions.first(where: { $0.interim }) {
            return remote.nickname
        }
        if controller.handsFree || controller.pttHeld { return "나" }
        return nil
    }

    private var captionList: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 8) {
                if !controller.interimCaption.isEmpty,
                   captionVisible(rememberedChannel(id: "interim-local", peerId: controller.selfPeer?.peerId)) {
                    captionRow(
                        id: "interim-local",
                        at: Date(),
                        channel: rememberedChannel(id: "interim-local", peerId: controller.selfPeer?.peerId),
                        speaker: "나",
                        text: controller.interimCaption,
                        interim: true
                    )
                }
                ForEach(visibleInterimCaptions) { line in
                    captionRow(
                        id: line.id,
                        at: parseDate(line.at),
                        channel: rememberedChannel(id: line.id, peerId: line.fromPeerId),
                        speaker: line.nickname,
                        text: line.text,
                        interim: true
                    )
                }
                ForEach(visibleFinalCaptions) { line in
                    captionRow(
                        id: line.id,
                        at: parseDate(line.at),
                        channel: rememberedChannel(id: line.id, peerId: line.fromPeerId),
                        speaker: line.nickname,
                        text: line.text,
                        interim: false
                    )
                }
                if visibleFinalCaptions.isEmpty && visibleInterimCaptions.isEmpty && !localInterimVisible {
                    Text("아직 자막이 없습니다.")
                        .font(.subheadline)
                        .foregroundStyle(IntercomTheme.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxHeight: .infinity)
        .padding(10)
        .background(IntercomTheme.panel.opacity(0.9))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(IntercomTheme.line, lineWidth: 1))
    }

    private func captionRow(
        id: String,
        at: Date,
        channel: ChannelId,
        speaker: String,
        text: String,
        interim: Bool
    ) -> some View {
        let tone = PhoneCueTone.from(text)
        let important = tone != .normal && !interim
        return VStack(alignment: .leading, spacing: 6) {
            (
                Text("[\(timeLabel(at))]")
                    .font(.caption2.monospacedDigit())
                    .foregroundColor(IntercomTheme.muted)
                + Text("[\(channel.label)] ")
                    .font(.caption2.weight(.bold))
                    .foregroundColor(IntercomTheme.accent)
                + Text("\(speaker): ")
                    .font(.caption.weight(.semibold))
                    .foregroundColor(IntercomTheme.text)
                + Text(text)
                    .font(.system(size: controller.captionSize.fontSize))
                    .foregroundColor(IntercomTheme.text)
            )
            .italic(interim)
            .fixedSize(horizontal: false, vertical: true)

            if important {
                Button(ackedIds.contains(id) ? "확인됨" : "OK") {
                    ackedIds.insert(id)
                    haptic(.medium)
                    controller.textCaptionDraft = "OK: \(text)"
                    controller.sendTextCaption()
                }
                .font(.caption.weight(.bold))
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(ackedIds.contains(id) ? IntercomTheme.line : toneColor(tone))
                .foregroundStyle(ackedIds.contains(id) ? IntercomTheme.muted : Color.black)
                .clipShape(RoundedRectangle(cornerRadius: 8))
                .disabled(ackedIds.contains(id))
            }
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(important ? toneColor(tone).opacity(0.12) : Color.clear)
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(important ? toneColor(tone) : Color.clear, lineWidth: important ? 1.5 : 0)
        )
    }

    // MARK: - 탭별 상용구. 개수가 적으면 크게, 많으면 화면 너비에 나눠 누르게 한다.

    private func macroStrip(channel: ChannelId) -> some View {
        let pad = UIDevice.current.userInterfaceIdiom == .pad
        let slots = macros.count + 1
        let columns = macroColumns(count: slots, pad: pad)
        let buttonHeight = macroButtonHeight(count: slots, pad: pad)
        let rows = Int(ceil(Double(slots) / Double(columns)))
        let areaHeight = min(CGFloat(rows) * (buttonHeight + 8) + (editingMacros ? 28 : 4), pad ? 340 : 240)
        return VStack(alignment: .leading, spacing: 6) {
            if editingMacros {
                HStack {
                    Text("끌어서 순서, 눌러서 색")
                        .font(.caption)
                        .foregroundStyle(IntercomTheme.muted)
                    Spacer()
                    Button("편집 끝") { editingMacros = false }
                        .font(.caption.weight(.semibold))
                }
            }
            ScrollView(.vertical, showsIndicators: false) {
                LazyVGrid(
                    columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: columns),
                    spacing: 8
                ) {
                    ForEach(macros, id: \.self) { item in
                        macroButton(item, height: buttonHeight)
                    }
                    Button {
                        addingMacro = true
                    } label: {
                        Text("+")
                            .font(.title3.weight(.bold))
                            .frame(maxWidth: .infinity)
                            .frame(height: buttonHeight)
                            .background(IntercomTheme.panel)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(IntercomTheme.line, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .frame(height: areaHeight)
    }

    private func macroButton(_ item: String, height: CGFloat) -> some View {
        let paint = macroColors[item]
        return Button(item) {
            if editingMacros {
                coloringMacro = item
            } else {
                sendMacroText(item)
            }
        }
        .font(height >= 60 ? .title3.weight(.bold) : .body.weight(.semibold))
        .lineLimit(2)
        .minimumScaleFactor(0.7)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .frame(height: height)
        .background(PhoneMacroPaint.fill(paint, item: item))
        .foregroundStyle(PhoneMacroPaint.ink(paint, item: item))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(
                    paint == nil || paint == "auto" ? toneColor(PhoneCueTone.from(item)) : Color.white.opacity(0.35),
                    lineWidth: PhoneCueTone.from(item) == .normal ? 1 : 2
                )
        )
        .buttonStyle(.plain)
        .onDrag {
            draggingMacro = item
            return NSItemProvider(object: item as NSString)
        }
        .onDrop(of: [.text], delegate: MacroDropDelegate(
            item: item,
            items: $macros,
            dragging: $draggingMacro,
            onCommit: { persistMacroOrder() }
        ))
        .contextMenu {
            Button("색 바꾸기") { coloringMacro = item }
            Button("삭제", role: .destructive) { deleteMacro(item) }
        }
    }

    private func macroColumns(count: Int, pad: Bool) -> Int {
        if pad {
            if count <= 4 { return 2 }
            if count <= 9 { return 3 }
            return 4
        }
        if count <= 2 { return 1 }
        if count <= 6 { return 2 }
        return 3
    }

    private func macroButtonHeight(count: Int, pad: Bool) -> CGFloat {
        if count <= 2 { return pad ? 84 : 72 }
        if count <= 4 { return pad ? 72 : 60 }
        if count <= 8 { return pad ? 58 : 52 }
        return 46
    }

    // MARK: - 하단 PTT · 핸즈프리 · 뮤트

    private var bottomTransmit: some View {
        VStack(spacing: 8) {
            LevelMeterView(level: controller.muted ? 0 : CGFloat(controller.webrtc.micLevel))
            HStack(alignment: .center, spacing: 8) {
                Button(controller.handsFree ? "핸즈프리 ON" : "핸즈프리") {
                    controller.setHandsFree(!controller.handsFree)
                    haptic(.light)
                }
                .font(.caption.weight(.bold))
                .frame(width: 84, height: 64)
                .background(controller.handsFree ? IntercomTheme.accent : IntercomTheme.bg)
                .foregroundStyle(controller.handsFree ? Color.white : IntercomTheme.text)
                .clipShape(RoundedRectangle(cornerRadius: 12))

                Text(controller.pttHeld ? "송신 중" : "PTT")
                    .font(.title2.weight(.heavy))
                    .frame(maxWidth: .infinity)
                    .frame(height: 88)
                    .background(controller.pttHeld ? IntercomTheme.preview : IntercomTheme.bg)
                    .foregroundStyle(controller.pttHeld ? Color.black : IntercomTheme.text)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(controller.pttHeld ? IntercomTheme.preview : IntercomTheme.line, lineWidth: 2)
                    )
                    .gesture(
                        DragGesture(minimumDistance: 0)
                            .onChanged { _ in
                                if !controller.pttHeld {
                                    controller.setPttHeld(true)
                                }
                            }
                            .onEnded { _ in
                                controller.setPttHeld(false)
                            }
                    )

                Button(controller.muted ? "뮤트 ON" : "뮤트") {
                    controller.setMuted(!controller.muted)
                    haptic(.light)
                }
                .font(.caption.weight(.bold))
                .frame(width: 84, height: 64)
                .background(controller.muted ? IntercomTheme.danger : IntercomTheme.bg)
                .foregroundStyle(controller.muted ? Color.white : IntercomTheme.text)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }
        }
        .padding(8)
        .background(IntercomTheme.panel.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func morePanel(selfPeer: RoomParticipant, room: RoomState) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("설정")
                    .font(.subheadline.weight(.semibold))
                Button(controller.listenMuted ? "소리 끔(자막만) ON" : "소리 끔(자막만)") {
                    controller.setListenMuted(!controller.listenMuted)
                }
                .buttonStyle(ToggleButtonStyle(active: controller.listenMuted))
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
                Button(keepAwake ? "화면 꺼짐 방지 ON" : "화면 꺼짐 방지") {
                    keepAwake.toggle()
                    applyWake()
                }
                .buttonStyle(ToggleButtonStyle(active: keepAwake))
                Button(touchLocked ? "터치 잠금 ON" : "터치 잠금") {
                    touchLocked = true
                    showMore = false
                }
                .buttonStyle(ToggleButtonStyle(active: touchLocked))
                Button("상용구 편집") {
                    editingMacros = true
                    showMore = false
                }
                .buttonStyle(SecondaryButtonStyle())
                HStack {
                    Button("참가자 \(room.participants.count)") { showParticipants = true }
                    Button("QR 초대") { showQR = true }
                    if selfPeer.role.canControlTally {
                        Button("탈리") { showTally = true }
                    }
                }
                .buttonStyle(SecondaryButtonStyle())
                if selfPeer.role.canControlAllCall {
                    AllCallBanner(
                        active: room.allCallActive,
                        canControl: true,
                        onStart: { controller.startAllCall() },
                        onStop: { controller.stopAllCall() }
                    )
                }
                Button("나가기") { controller.leave() }
                    .buttonStyle(ToggleButtonStyle(active: true, danger: true))
                Button("닫기") { showMore = false }
                    .buttonStyle(SecondaryButtonStyle())
            }
        }
        .frame(maxHeight: 240)
    }

    private var touchLockOverlay: some View {
        VStack {
            Spacer()
            Text("터치 잠금")
                .font(.headline)
            Text("아래를 길게 눌러 해제")
                .font(.caption)
                .foregroundStyle(IntercomTheme.muted)
            Text("잠금 해제")
                .font(.headline.weight(.bold))
                .padding(.horizontal, 24)
                .padding(.vertical, 14)
                .background(IntercomTheme.accent)
                .clipShape(Capsule())
                .onLongPressGesture(minimumDuration: 0.8) {
                    touchLocked = false
                    haptic(.medium)
                }
                .padding(.bottom, 40)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black.opacity(0.55))
    }

    private var cueBorder: some View {
        let latest = controller.captions.first(where: { !$0.interim })?.text
            ?? (controller.room?.allCallActive == true ? "긴급" : "")
        let tone = PhoneCueTone.from(latest)
        return RoundedRectangle(cornerRadius: 0)
            .stroke(tone == .normal ? Color.clear : toneColor(tone), lineWidth: tone == .normal ? 0 : 4)
            .ignoresSafeArea()
            .allowsHitTesting(false)
    }

    private var tallyBackground: Color {
        switch controller.selfPeer?.tally {
        case .preview: return IntercomTheme.preview.opacity(0.08)
        case .program: return IntercomTheme.program.opacity(0.10)
        default: return IntercomTheme.bg
        }
    }

    // MARK: - helpers

    private func reloadMacros() {
        let channel = controller.selfPeer?.channel ?? .ALL
        macros = PhoneMacroStore.load(channel: channel)
        macroColors = PhoneMacroStore.loadColors(channel: channel)
    }

    private func persistMacroOrder() {
        let channel = controller.selfPeer?.channel ?? .ALL
        PhoneMacroStore.save(channel: channel, items: macros)
    }

    private func setMacroColor(_ item: String, _ color: String) {
        let channel = controller.selfPeer?.channel ?? .ALL
        if color == "auto" {
            macroColors.removeValue(forKey: item)
        } else {
            macroColors[item] = color
        }
        PhoneMacroStore.saveColors(channel: channel, colors: macroColors)
    }

    private func sendMacroText(_ text: String) {
        let tone = PhoneCueTone.from(text)
        if tone != .normal { haptic(tone == .cut ? .heavy : .medium) }
        controller.textCaptionDraft = text
        controller.sendTextCaption()
        snapshotCaptionChannels()
    }

    private func addMacro() {
        let text = newMacroDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        newMacroDraft = ""
        guard !text.isEmpty else { return }
        let channel = controller.selfPeer?.channel ?? .ALL
        if !macros.contains(text) {
            macros.append(text)
            PhoneMacroStore.save(channel: channel, items: macros)
        }
    }

    private func deleteMacro(_ item: String) {
        let channel = controller.selfPeer?.channel ?? .ALL
        macros.removeAll { $0 == item }
        macroColors.removeValue(forKey: item)
        if macros.isEmpty {
            macros = PhoneMacroStore.defaults(for: channel)
        }
        PhoneMacroStore.save(channel: channel, items: macros)
        PhoneMacroStore.saveColors(channel: channel, colors: macroColors)
    }

    private func channelFor(_ peerId: String) -> ChannelId {
        controller.room?.participants.first(where: { $0.peerId == peerId })?.channel ?? .ALL
    }

    private var localInterimVisible: Bool {
        guard !controller.interimCaption.isEmpty else { return false }
        return captionVisible(rememberedChannel(id: "interim-local", peerId: controller.selfPeer?.peerId))
    }

    private var visibleInterimCaptions: [CaptionLine] {
        controller.captions.filter(\.interim).filter {
            captionVisible(rememberedChannel(id: $0.id, peerId: $0.fromPeerId))
        }
    }

    private var visibleFinalCaptions: [CaptionLine] {
        Array(controller.captions.filter { !$0.interim }.suffix(30).reversed()).filter {
            captionVisible(rememberedChannel(id: $0.id, peerId: $0.fromPeerId))
        }
    }

    /// 전체 탭은 모든 자막, 다른 탭은 그 탭 그룹 자막만 본다.
    private func captionVisible(_ channel: ChannelId) -> Bool {
        let tab = controller.selfPeer?.channel ?? .ALL
        return tab == .ALL || channel == tab
    }

    private func rememberedChannel(id: String, peerId: String?) -> ChannelId {
        if let saved = captionChannels[id] { return saved }
        return peerId.map(channelFor) ?? (controller.selfPeer?.channel ?? .ALL)
    }

    private func snapshotCaptionChannels() {
        if !controller.interimCaption.isEmpty, captionChannels["interim-local"] == nil {
            captionChannels["interim-local"] = controller.selfPeer?.channel ?? .ALL
        }
        for line in controller.captions where captionChannels[line.id] == nil {
            captionChannels[line.id] = channelFor(line.fromPeerId)
        }
    }

    private func parseDate(_ raw: String) -> Date {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = iso.date(from: raw) { return date }
        iso.formatOptions = [.withInternetDateTime]
        return iso.date(from: raw) ?? Date()
    }

    private func timeLabel(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        return f.string(from: date)
    }

    private func hapticLatestCueIfNeeded() {
        guard let line = controller.captions.first(where: { !$0.interim }) else { return }
        guard line.id != lastCueHapticId else { return }
        lastCueHapticId = line.id
        let tone = PhoneCueTone.from(line.text)
        if tone == .cut { haptic(.heavy) }
        else if tone != .normal { haptic(.medium) }
    }

    private func toneColor(_ tone: PhoneCueTone) -> Color {
        switch tone {
        case .wait: return Color.yellow
        case .go: return IntercomTheme.preview
        case .cut: return IntercomTheme.danger
        case .normal: return IntercomTheme.line
        }
    }

    private func applyWake() {
        UIApplication.shared.isIdleTimerDisabled = keepAwake
    }

    private func haptic(_ style: UIImpactFeedbackGenerator.FeedbackStyle) {
        UIImpactFeedbackGenerator(style: style).impactOccurred()
    }
}

/// 상용구를 다른 버튼 위에 놓으면 그 자리로 옮긴다.
private struct MacroDropDelegate: DropDelegate {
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

struct HeaderChipButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.caption.weight(.semibold))
            .lineLimit(1)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(IntercomTheme.bg)
            .foregroundStyle(IntercomTheme.text)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(IntercomTheme.line, lineWidth: 1))
            .opacity(configuration.isPressed ? 0.7 : 1)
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
