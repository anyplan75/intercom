import AVFoundation
import Combine
import Foundation
import Speech

/// SFSpeechRecognizer(ko-KR). 권한 거부·오프라인 시 텍스트 폴백 신호.
@MainActor
final class SpeechRecognizerManager: ObservableObject {
    @Published private(set) var isAvailable: Bool = false
    @Published private(set) var isAuthorized: Bool = false
    @Published private(set) var isRunning: Bool = false
    @Published private(set) var requiresTextFallback: Bool = false
    @Published var interimText: String = ""
    @Published private(set) var lastError: String?

    var onInterim: ((String) -> Void)?
    var onFinal: ((String) -> Void)?

    private var recognizer: SFSpeechRecognizer?
    private var wantsRunning = false
    /// WebRTC가 이미 마이크를 쓰는 동안 두 번째 AVAudioEngine을 켜면
    /// 아이패드에서 앱이 종료될 수 있다. 자막용 소리는 녹음기로만 모은다.
    private var recorder: AVAudioRecorder?
    private var recordingURL: URL?
    private let captionLock = NSLock()
    private var captionTimer: Timer?
    private var captionTask: SFSpeechRecognitionTask?
    private var captionEpoch = 0
    private var captionBusy = false
    private var captionUsedServer = false

    init() {
        recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ko-KR"))
        isAvailable = recognizer?.isAvailable == true
    }

    func requestAuthorization() async {
        let status = await withCheckedContinuation { (cont: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in
            SFSpeechRecognizer.requestAuthorization { cont.resume(returning: $0) }
        }
        switch status {
        case .authorized:
            isAuthorized = true
            requiresTextFallback = !(recognizer?.isAvailable == true)
        case .denied, .restricted:
            isAuthorized = false
            requiresTextFallback = true
            lastError = "음성 인식 권한이 없어 텍스트 자막을 사용합니다."
        case .notDetermined:
            isAuthorized = false
            requiresTextFallback = true
        @unknown default:
            isAuthorized = false
            requiresTextFallback = true
        }
        isAvailable = recognizer?.isAvailable == true
        if !isAvailable {
            requiresTextFallback = true
        }
    }

    func start() {
        wantsRunning = true
        guard isAuthorized, let recognizer, recognizer.isAvailable else {
            requiresTextFallback = true
            return
        }
        if isRunning, recorder?.isRecording == true { return }
        stopCaptureOnly()

        captionEpoch += 1
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("intercom-caption-\(captionEpoch).caf")
        try? FileManager.default.removeItem(at: url)

        let sessionRate = AVAudioSession.sharedInstance().sampleRate
        let sampleRate = sessionRate > 0 ? sessionRate : 44_100
        let settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatLinearPCM),
            AVSampleRateKey: sampleRate,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false
        ]

        do {
            let next = try AVAudioRecorder(url: url, settings: settings)
            next.isMeteringEnabled = false
            guard next.prepareToRecord(), next.record() else {
                lastError = "자막 녹음을 시작하지 못했습니다."
                return
            }
            recorder = next
            recordingURL = url
        } catch {
            lastError = "자막 녹음을 시작하지 못했습니다."
            return
        }

        beginCaptionCapture()
        isRunning = true
    }

    func stop() {
        wantsRunning = false
        recorder?.stop()
        recorder = nil
        captionTimer?.invalidate()
        captionTimer = nil
        recognizeCaptionFile(final: true)
        isRunning = false
    }

    private func beginCaptionCapture() {
        captionTimer?.invalidate()
        captionTask?.cancel()
        captionTask = nil
        captionBusy = false
        captionUsedServer = false
        captionTimer = Timer.scheduledTimer(withTimeInterval: 1.1, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.recognizeCaptionFile(final: false)
            }
        }
    }

    private func recognizeCaptionFile(final: Bool) {
        guard let recognizer, let source = recordingURL else { return }
        if captionBusy && !final { return }
        guard FileManager.default.fileExists(atPath: source.path) else { return }

        let snapshot = FileManager.default.temporaryDirectory
            .appendingPathComponent("intercom-caption-\(captionEpoch)-\(final ? "final" : "part").caf")
        captionLock.lock()
        do {
            if FileManager.default.fileExists(atPath: snapshot.path) {
                try FileManager.default.removeItem(at: snapshot)
            }
            try FileManager.default.copyItem(at: source, to: snapshot)
        } catch {
            captionLock.unlock()
            if final {
                lastError = "자막 녹음 파일을 만들지 못했습니다."
            }
            return
        }
        captionLock.unlock()

        // 녹음이 막 시작돼 파일이 너무 짧으면 이번 중간 인식은 건너뛴다.
        let size = (try? FileManager.default.attributesOfItem(atPath: snapshot.path)[.size] as? NSNumber)?.intValue ?? 0
        if size < 2048 {
            try? FileManager.default.removeItem(at: snapshot)
            return
        }

        captionBusy = true
        let epoch = captionEpoch
        let onDevice = recognizer.supportsOnDeviceRecognition && !captionUsedServer
        captionTask?.cancel()
        let request = SFSpeechURLRecognitionRequest(url: snapshot)
        request.shouldReportPartialResults = false
        request.requiresOnDeviceRecognition = onDevice
        captionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            Task { @MainActor in
                guard let self else { return }
                if epoch == self.captionEpoch {
                    self.captionBusy = false
                }
                try? FileManager.default.removeItem(at: snapshot)
                guard epoch == self.captionEpoch else { return }
                if let result {
                    let text = result.bestTranscription.formattedString.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !text.isEmpty else { return }
                    if final {
                        self.interimText = ""
                        self.onFinal?(text)
                    } else if self.wantsRunning {
                        self.interimText = text
                        self.onInterim?(text)
                    }
                    return
                }
                // 기기 안 인식이 실패하면 서버 인식으로 한 번 더 시도한다.
                if error != nil, onDevice, !self.captionUsedServer {
                    self.captionUsedServer = true
                    self.captionBusy = false
                    self.recognizeCaptionFile(final: final)
                } else if let error, final {
                    self.lastError = error.localizedDescription
                }
            }
        }
    }

    private func stopCaptureOnly() {
        captionTimer?.invalidate()
        captionTimer = nil
        captionTask?.cancel()
        captionTask = nil
        captionBusy = false
        recorder?.stop()
        recorder = nil
        isRunning = false
    }
}
