import AVFoundation
import Combine
import Network
import UIKit

/// 현장용 오디오 세션 + 네트워크 경로 감시(Wi-Fi↔LTE 재연결 트리거)
@MainActor
final class AudioSessionManager: ObservableObject {
    static let shared = AudioSessionManager()

    @Published private(set) var routeLabel: String = "스피커"
    @Published private(set) var isConfigured: Bool = false
    @Published private(set) var pathSatisfied: Bool = true
    @Published private(set) var usesExpensivePath: Bool = false
    @Published private(set) var pathUpdateToken: Int = 0

    private let monitor = NWPathMonitor()
    private let monitorQueue = DispatchQueue(label: "com.anyplan.intercom.path")
    private var observers: [NSObjectProtocol] = []
    private var lastPathDescription: String = ""

    private init() {}

    func configureForIntercom() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(
            .playAndRecord,
            mode: .voiceChat,
            options: [
                .defaultToSpeaker,
                .allowBluetooth,
                .allowBluetoothA2DP,
                .mixWithOthers
            ]
        )
        try session.setActive(true, options: [.notifyOthersOnDeactivation])
        UIApplication.shared.isIdleTimerDisabled = true
        isConfigured = true
        refreshRouteLabel()
        startObserving()
        startPathMonitor()
    }

    func tearDown() {
        UIApplication.shared.isIdleTimerDisabled = false
        stopObserving()
        monitor.cancel()
        do {
            try AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        } catch {
            // 현장에서는 세션 종료 실패를 치명으로 보지 않음
        }
        isConfigured = false
    }

    private func startObserving() {
        stopObserving()
        let center = NotificationCenter.default
        observers.append(center.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.refreshRouteLabel()
            }
        })
        observers.append(center.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            Task { @MainActor in
                self?.handleInterruption(note)
            }
        })
    }

    private func stopObserving() {
        let center = NotificationCenter.default
        for token in observers {
            center.removeObserver(token)
        }
        observers.removeAll()
    }

    private func handleInterruption(_ note: Notification) {
        guard
            let info = note.userInfo,
            let typeValue = info[AVAudioSessionInterruptionTypeKey] as? UInt,
            let type = AVAudioSession.InterruptionType(rawValue: typeValue)
        else { return }

        switch type {
        case .began:
            break
        case .ended:
            let optionsValue = info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
            let options = AVAudioSession.InterruptionOptions(rawValue: optionsValue)
            if options.contains(.shouldResume) {
                try? AVAudioSession.sharedInstance().setActive(true)
            }
        @unknown default:
            break
        }
    }

    private func refreshRouteLabel() {
        let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
        if let first = outputs.first {
            switch first.portType {
            case .headphones, .headsetMic:
                routeLabel = "유선 이어폰"
            case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE:
                routeLabel = "블루투스"
            case .builtInSpeaker:
                routeLabel = "스피커"
            case .builtInReceiver:
                routeLabel = "수화기"
            default:
                routeLabel = first.portName
            }
        } else {
            routeLabel = "스피커"
        }
    }

    private func startPathMonitor() {
        monitor.pathUpdateHandler = { [weak self] path in
            Task { @MainActor in
                guard let self else { return }
                let description = Self.describe(path)
                let changed = description != self.lastPathDescription
                self.lastPathDescription = description
                self.pathSatisfied = path.status == .satisfied
                self.usesExpensivePath = path.isExpensive
                if changed {
                    self.pathUpdateToken += 1
                }
            }
        }
        monitor.start(queue: monitorQueue)
    }

    private static func describe(_ path: NWPath) -> String {
        var parts: [String] = []
        if path.usesInterfaceType(.wifi) { parts.append("wifi") }
        if path.usesInterfaceType(.cellular) { parts.append("cellular") }
        if path.usesInterfaceType(.wiredEthernet) { parts.append("wired") }
        if path.isExpensive { parts.append("expensive") }
        parts.append(path.status == .satisfied ? "ok" : "down")
        return parts.joined(separator: "|")
    }
}
