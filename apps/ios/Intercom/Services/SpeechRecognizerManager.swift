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

    private let audioEngine = AVAudioEngine()
    private var recognizer: SFSpeechRecognizer?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var wantsRunning = false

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
        stopEngineOnly()

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if #available(iOS 16, *) {
            request.addsPunctuation = true
        }
        request.requiresOnDeviceRecognition = false
        self.request = request

        let input = audioEngine.inputNode
        let format = input.outputFormat(forBus: 0)
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
            self?.request?.append(buffer)
        }

        do {
            audioEngine.prepare()
            try audioEngine.start()
        } catch {
            lastError = "음성 인식 오디오 엔진 시작 실패"
            requiresTextFallback = true
            return
        }

        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            Task { @MainActor in
                guard let self else { return }
                if let result {
                    let text = result.bestTranscription.formattedString.trimmingCharacters(in: .whitespacesAndNewlines)
                    if result.isFinal {
                        self.interimText = ""
                        if !text.isEmpty {
                            self.onFinal?(text)
                        }
                    } else {
                        self.interimText = text
                        if !text.isEmpty {
                            self.onInterim?(text)
                        }
                    }
                }
                if let error {
                    let ns = error as NSError
                    // 취소/무음은 재시작
                    if ns.domain == "kAFAssistantErrorDomain" && (ns.code == 1110 || ns.code == 1101) {
                        if self.wantsRunning {
                            self.restartSoon()
                        }
                        return
                    }
                    self.lastError = error.localizedDescription
                    if self.wantsRunning {
                        self.requiresTextFallback = true
                        self.restartSoon()
                    }
                } else if result?.isFinal == true, self.wantsRunning {
                    self.restartSoon()
                }
            }
        }
        isRunning = true
    }

    func stop() {
        wantsRunning = false
        stopEngineOnly()
        isRunning = false
        interimText = ""
    }

    private func restartSoon() {
        stopEngineOnly()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self, self.wantsRunning else { return }
            self.start()
        }
    }

    private func stopEngineOnly() {
        task?.cancel()
        task = nil
        request?.endAudio()
        request = nil
        if audioEngine.isRunning {
            audioEngine.stop()
        }
        audioEngine.inputNode.removeTap(onBus: 0)
    }
}
