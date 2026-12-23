import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
#if targetEnvironment(macCatalyst)
import AVFoundation
#else
import VisionKit
#endif

struct JoinView: View {
    @EnvironmentObject private var controller: IntercomController
    @State private var serverURL: String = Self.defaultServerURL()
    @State private var nickname: String = ""
    @State private var phone: String = ""
    @State private var password: String = ""
    /// 다시 켜도 이전 선택을 기억하지 않는다. 아이폰은 처음부터 게스트.
    @State private var screen: HostOrJoin? = Self.canChooseLead ? nil : .join
    @State private var inviteSecret: String = ""
    @State private var role: IntercomRole = .crew
    @State private var channel: ChannelId = .ALL
    @State private var showScanner = false
    @State private var scanNote: String?

    private static let signalingURLDefaultsKey = "intercom.signalingURL"

    /// 패드·맥만 총괄을 고를 수 있다. 아이폰은 항상 게스트.
    private static var canChooseLead: Bool {
        #if targetEnvironment(macCatalyst)
        return true
        #else
        return UIDevice.current.userInterfaceIdiom == .pad
        #endif
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("SMART INTERCOM")
                        .font(.caption)
                        .tracking(2)
                        .foregroundStyle(IntercomTheme.muted)
                    Text("스마트인터컴")
                        .font(.largeTitle.weight(.semibold))
                        .foregroundStyle(IntercomTheme.text)
                    Text(screen == .host
                         ? "총괄로 시작합니다. 이름·전화번호·비밀번호로 로그인합니다."
                         : screen == .join
                         ? "게스트로 입장합니다. 이름·전화번호·비밀번호를 입력합니다."
                         : "이름·전화번호·비밀번호로 로그인한 뒤 총괄인지 게스트인지 고릅니다.")
                        .font(.subheadline)
                        .foregroundStyle(IntercomTheme.muted)
                }

                card {
                    if Self.canChooseLead {
                        HStack(spacing: 8) {
                            choiceButton("총괄", selected: screen == .host) { screen = .host }
                            choiceButton("게스트", selected: screen == .join) { screen = .join }
                        }
                    } else {
                        Text("아이폰은 게스트로만 입장합니다.")
                            .font(.caption)
                            .foregroundStyle(IntercomTheme.muted)
                    }

                    if screen == .host {
                        Text("역할: 총괄감독 (공연 트리). 시작하면 참가자용 QR과 문자 링크가 나옵니다.")
                            .font(.caption)
                            .foregroundStyle(IntercomTheme.muted)
                    } else if screen == .join {
                        Button(showScanner ? "QR 스캔 닫기" : "QR 찍기") {
                            showScanner.toggle()
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(IntercomTheme.muted)
                        if showScanner {
                            QRScannerView { raw in
                                applyScanned(raw)
                                showScanner = false
                            }
                            .frame(height: 220)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }
                        if let scanNote {
                            Text(scanNote)
                                .font(.caption2)
                                .foregroundStyle(IntercomTheme.muted)
                        }
                    }

                    field("이름", text: $nickname, prompt: screen == .host ? "총괄" : "CAM1")
                    field("전화번호", text: $phone, prompt: "01012345678")
                    secureField("비밀번호", text: $password, prompt: "4자 이상")

                    if screen == .join {
                        HStack(spacing: 12) {
                            labeled("역할 그룹") {
                                Picker("역할 그룹", selection: $role) {
                                    ForEach(IntercomRole.joinPickerCases.filter { $0 != .lead }) { item in
                                        Text(item.label).tag(item)
                                    }
                                }
                                .pickerStyle(.menu)
                                .tint(IntercomTheme.text)
                                .onChange(of: role) { newValue in
                                    channel = newValue.defaultChannel
                                }
                            }
                            labeled("채널") {
                                Picker("채널", selection: $channel) {
                                    ForEach(ChannelId.allCases) { item in
                                        Text(item.label).tag(item)
                                    }
                                }
                                .pickerStyle(.menu)
                                .tint(IntercomTheme.text)
                            }
                        }
                    }

                    if serverURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text("연결 설정이 없습니다. 앱을 다시 설치해 주세요.")
                            .font(.caption2)
                            .foregroundStyle(Color.orange.opacity(0.9))
                    }

                    if let error = controller.errorMessage {
                        Text(error)
                            .font(.footnote)
                            .foregroundStyle(Color.red.opacity(0.9))
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.red.opacity(0.12))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    if !controller.overlapRoomIds.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("같은 비밀번호의 방이 여러 개입니다. 들어갈 방을 고르세요.")
                                .font(.caption)
                                .foregroundStyle(IntercomTheme.muted)
                            ForEach(controller.overlapRoomIds, id: \.self) { roomId in
                                Button(roomId) {
                                    Task { await submit(roomId: roomId) }
                                }
                                .buttonStyle(.plain)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 10)
                                .background(IntercomTheme.bg)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                            }
                        }
                    }

                    Button {
                        Task { await submit(roomId: "") }
                    } label: {
                        Text(controller.joining
                             ? (screen == .host ? "총괄 세션 시작 중…" : "입장 중…")
                             : (screen == .host ? "총괄로 시작 (마이크 허용)" : screen == .join ? "게스트로 입장 (마이크 허용)" : "총괄 또는 게스트를 고르세요"))
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(.white)
                    .background(canSubmit ? IntercomTheme.accent : IntercomTheme.line)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                    .disabled(!canSubmit)
                }
            }
            .padding(20)
        }
        .onAppear {
            applyPendingInvite()
            if !Self.canChooseLead {
                screen = .join
            }
        }
        .onOpenURL { url in
            handleOpenURL(url)
        }
        .onChange(of: controller.pendingInviteSecret) { _ in
            applyPendingInvite()
        }
    }

    private var canSubmit: Bool {
        if controller.joining { return false }
        if serverURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return false }
        guard let screen else { return false }
        if screen == .host && !Self.canChooseLead { return false }
        let digits = phone.filter(\.isNumber)
        return !nickname.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && digits.count >= 10 && digits.count <= 11
            && password.trimmingCharacters(in: .whitespacesAndNewlines).count >= 4
    }

    private func submit(roomId: String = "") async {
        let url = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if screen == .host, Self.canChooseLead {
            await controller.join(
                JoinFormValues(
                    serverURL: url,
                    roomId: "",
                    nickname: nickname.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "총괄" : nickname,
                    entryMode: .host,
                    inviteSecret: password.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        ? HostInviteStore.load()
                        : password,
                    phone: phone,
                    password: password,
                    role: .lead,
                    channel: .ALL
                )
            )
            return
        }
        guard screen == .join else { return }
        await controller.join(
            JoinFormValues(
                serverURL: url,
                roomId: roomId,
                nickname: nickname,
                entryMode: .join,
                inviteSecret: inviteSecret.isEmpty ? password : inviteSecret,
                phone: phone,
                password: password,
                role: role == .lead ? .crew : role,
                channel: channel
            )
        )
    }

    private func applyPendingInvite() {
        if let secret = controller.pendingInviteSecret, secret.count >= 4 {
            inviteSecret = secret
            password = secret
            screen = .join
            controller.pendingInviteSecret = nil
        } else if let room = UserDefaults.standard.string(forKey: "pendingRoom"), !room.isEmpty {
            UserDefaults.standard.removeObject(forKey: "pendingRoom")
        }
        if let pending = UserDefaults.standard.string(forKey: "pendingInvite"), pending.count >= 4 {
            inviteSecret = pending
            password = pending
            screen = .join
            UserDefaults.standard.removeObject(forKey: "pendingInvite")
        }
    }

    private func handleOpenURL(_ url: URL) {
        let parsed = InviteLink.parse(url.absoluteString)
        if let signaling = parsed.signalingURL, !signaling.isEmpty {
            serverURL = signaling
            Self.persistSignalingURL(signaling)
        }
        if let secret = parsed.secret {
            inviteSecret = secret
            password = secret
            screen = .join
            controller.pendingInviteSecret = secret
            UserDefaults.standard.set(secret, forKey: "pendingInvite")
        }
    }

    private func applyScanned(_ raw: String) {
        let parsed = InviteLink.parse(raw)
        if let signaling = parsed.signalingURL, !signaling.isEmpty {
            serverURL = signaling
        }
        if let secret = parsed.secret {
            inviteSecret = secret
            password = secret
            screen = .join
            scanNote = "QR에서 비밀번호를 읽었습니다."
        } else {
            scanNote = "QR에서 초대 정보를 찾지 못했습니다."
        }
    }

    private func choiceButton(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(selected ? IntercomTheme.accent : IntercomTheme.bg)
                .foregroundStyle(selected ? Color.white : IntercomTheme.text)
                .clipShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }

    private func field(_ title: String, text: Binding<String>, prompt: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption)
                .foregroundStyle(IntercomTheme.muted)
            TextField(prompt, text: text)
                .padding(12)
                .background(IntercomTheme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(IntercomTheme.line, lineWidth: 1)
                )
                .foregroundStyle(IntercomTheme.text)
                #if canImport(UIKit)
                .keyboardType(title == "전화번호" ? .phonePad : .default)
                #endif
        }
    }

    private func secureField(_ title: String, text: Binding<String>, prompt: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption)
                .foregroundStyle(IntercomTheme.muted)
            SecureField(prompt, text: text)
                .padding(12)
                .background(IntercomTheme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(IntercomTheme.line, lineWidth: 1)
                )
                .foregroundStyle(IntercomTheme.text)
        }
    }

    private func labeled<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption)
                .foregroundStyle(IntercomTheme.muted)
            content()
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(IntercomTheme.bg)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(IntercomTheme.line, lineWidth: 1)
                )
        }
    }

    private func card<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            content()
        }
        .padding(16)
        .background(IntercomTheme.panel.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: 18))
        .overlay(
            RoundedRectangle(cornerRadius: 18)
                .stroke(IntercomTheme.line, lineWidth: 1)
        )
    }

    private static func defaultServerURL() -> String {
        if let saved = UserDefaults.standard.string(forKey: signalingURLDefaultsKey) {
            let trimmed = saved.trimmingCharacters(in: .whitespacesAndNewlines)
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if !trimmed.isEmpty {
                return trimmed
            }
        }
        if let fromPlist = Bundle.main.object(forInfoDictionaryKey: "INTERCOM_SIGNALING_URL") as? String {
            let trimmed = fromPlist.trimmingCharacters(in: .whitespacesAndNewlines)
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if !trimmed.isEmpty,
               !trimmed.hasPrefix("$("),
               trimmed != "http:",
               trimmed != "https:" {
                return trimmed
            }
        }
        #if DEBUG
        return "http://127.0.0.1:3100"
        #else
        return ""
        #endif
    }

    private static func persistSignalingURL(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if trimmed.isEmpty {
            UserDefaults.standard.removeObject(forKey: signalingURLDefaultsKey)
        } else {
            UserDefaults.standard.set(trimmed, forKey: signalingURLDefaultsKey)
        }
    }
}

private enum HostOrJoin: String {
    case host
    case join
}

#if targetEnvironment(macCatalyst)
/// 맥 Catalyst는 VisionKit 스캐너가 없어 카메라 메타데이터로 QR만 읽음.
private struct QRScannerView: UIViewControllerRepresentable {
    var onCode: (String) -> Void

    func makeUIViewController(context: Context) -> UIViewController {
        let vc = CatalystQRScannerController()
        vc.onCode = onCode
        return vc
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {}
}

private final class CatalystQRScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onCode: ((String) -> Void)?
    private let session = AVCaptureSession()
    private var preview: AVCaptureVideoPreviewLayer?
    private var handled = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            startSession()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] ok in
                DispatchQueue.main.async {
                    if ok { self?.startSession() }
                }
            }
        default:
            break
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if session.isRunning { session.stopRunning() }
    }

    private func startSession() {
        guard session.inputs.isEmpty else { return }
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else { return }
        session.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else { return }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: DispatchQueue.main)
        if output.availableMetadataObjectTypes.contains(.qr) {
            output.metadataObjectTypes = [.qr]
        }
        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        layer.frame = view.bounds
        view.layer.addSublayer(layer)
        preview = layer
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.session.startRunning()
        }
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard !handled else { return }
        for item in metadataObjects {
            if let code = item as? AVMetadataMachineReadableCodeObject,
               code.type == .qr,
               let raw = code.stringValue, !raw.isEmpty {
                handled = true
                onCode?(raw)
                return
            }
        }
    }
}
#else
private struct QRScannerView: UIViewControllerRepresentable {
    var onCode: (String) -> Void

    func makeUIViewController(context: Context) -> UIViewController {
        if #available(iOS 16.0, *), DataScannerViewController.isSupported {
            let scanner = DataScannerViewController(
                recognizedDataTypes: [.barcode(symbologies: [.qr])],
                qualityLevel: .balanced,
                recognizesMultipleItems: false,
                isHighlightingEnabled: true
            )
            scanner.delegate = context.coordinator
            try? scanner.startScanning()
            return scanner
        }
        let fallback = UIViewController()
        fallback.view.backgroundColor = .black
        return fallback
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {}

    func makeCoordinator() -> Coordinator {
        Coordinator(onCode: onCode)
    }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onCode: (String) -> Void
        init(onCode: @escaping (String) -> Void) {
            self.onCode = onCode
        }

        func dataScanner(_ dataScanner: DataScannerViewController, didTapOn item: RecognizedItem) {
            if case .barcode(let barcode) = item, let raw = barcode.payloadStringValue {
                onCode(raw)
            }
        }

        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in addedItems {
                if case .barcode(let barcode) = item, let raw = barcode.payloadStringValue {
                    onCode(raw)
                    return
                }
            }
        }
    }
}
#endif
