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
    /// 맥 Catalyst는 버퍼 스트리밍 인식이 무음으로 끝나는 경우가 있어, 녹음 파일을 다시 인식한다.
    private let captionLock = NSLock()
    private var captionBuffers: [AVAudioPCMBuffer] = []
    private var captionFrames: AVAudioFramePosition = 0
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
        stopEngineOnly()

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if #available(iOS 16, *) {
            request.addsPunctuation = true
        }
        request.requiresOnDeviceRecognition = false
        self.request = request

        let input = audioEngine.inputNode
        input.removeTap(onBus: 0)
        // 포맷을 직접 넘기면 입출력 장치가 바뀐 뒤 하드웨어와 달라져 앱이 종료된다.
        // nil이면 지금 버스 포맷을 그대로 쓴다.
        // 탭 버퍼는 콜백이 끝나면 다시 쓰일 수 있어 복사해서 넘긴다.
        let liveRequest = request
        input.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] buffer, _ in
            let copied = Self.copyBuffer(buffer)
            liveRequest.append(copied ?? buffer)
            #if targetEnvironment(macCatalyst)
            if let copied {
                self?.storeCaptionBuffer(copied)
            }
            #endif
        }
        #if targetEnvironment(macCatalyst)
        // 입력 노드를 그래프에 연결해야 탭에 실제 소리가 들어온다. 다시 나가지 않게 음량은 0.
        let inputFormat = input.outputFormat(forBus: 0)
        if inputFormat.sampleRate > 0, inputFormat.channelCount > 0 {
            audioEngine.connect(input, to: audioEngine.mainMixerNode, format: inputFormat)
            audioEngine.mainMixerNode.outputVolume = 0
        }
        #endif

        do {
            audioEngine.prepare()
            try audioEngine.start()
        } catch {
            lastError = "음성 인식 오디오 엔진 시작 실패"
            requiresTextFallback = true
            return
        }

        #if targetEnvironment(macCatalyst)
        beginCaptionCapture()
        isRunning = true
        return
        #endif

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
        // 바로 cancel 하면 확정 결과가 오기 전에 중간 글자가 사라진다.
        // 오디오만 끝내고 짧게 기다린 뒤 인식 작업을 정리한다.
        request?.endAudio()
        if audioEngine.isRunning {
            audioEngine.stop()
        }
        audioEngine.inputNode.removeTap(onBus: 0)
        #if targetEnvironment(macCatalyst)
        captionTimer?.invalidate()
        captionTimer = nil
        recognizeCaptionFile(final: true)
        #endif
        isRunning = false
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.85) { [weak self] in
            guard let self, !self.wantsRunning else { return }
            self.task?.cancel()
            self.task = nil
            self.request = nil
            self.interimText = ""
        }
    }

    private func restartSoon() {
        stopEngineOnly()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self, self.wantsRunning else { return }
            self.start()
        }
    }

    private static func copyBuffer(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength) else { return nil }
        copy.frameLength = buffer.frameLength
        let channels = Int(buffer.format.channelCount)
        let frames = Int(buffer.frameLength)
        let interleaved = buffer.format.isInterleaved
        let sampleCount = interleaved ? frames * max(channels, 1) : frames
        let channelLoops = interleaved ? 1 : max(channels, 1)
        if let src = buffer.floatChannelData, let dst = copy.floatChannelData {
            for ch in 0..<channelLoops {
                dst[ch].update(from: src[ch], count: sampleCount)
            }
            return copy
        }
        if let src = buffer.int16ChannelData, let dst = copy.int16ChannelData {
            for ch in 0..<channelLoops {
                dst[ch].update(from: src[ch], count: sampleCount)
            }
            return copy
        }
        return nil
    }

    private func storeCaptionBuffer(_ buffer: AVAudioPCMBuffer) {
        captionLock.lock()
        // 너무 긴 송신은 앞부분을 버리고 최근 30초만 인식한다.
        let sampleRate = max(buffer.format.sampleRate, 1)
        let limit = AVAudioFramePosition(sampleRate * 30)
        captionBuffers.append(buffer)
        captionFrames += AVAudioFramePosition(buffer.frameLength)
        while captionFrames > limit, let first = captionBuffers.first {
            captionFrames -= AVAudioFramePosition(first.frameLength)
            captionBuffers.removeFirst()
        }
        captionLock.unlock()
    }

    private func beginCaptionCapture() {
        captionTimer?.invalidate()
        captionTask?.cancel()
        captionTask = nil
        captionBusy = false
        captionUsedServer = false
        captionEpoch += 1
        captionLock.lock()
        captionBuffers.removeAll()
        captionFrames = 0
        captionLock.unlock()
        captionTimer = Timer.scheduledTimer(withTimeInterval: 1.1, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.recognizeCaptionFile(final: false)
            }
        }
    }

    private func recognizeCaptionFile(final: Bool) {
        guard let recognizer else { return }
        if captionBusy && !final { return }
        captionLock.lock()
        let buffers = captionBuffers
        captionLock.unlock()
        guard let format = buffers.first?.format, !buffers.isEmpty else { return }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("intercom-caption-\(captionEpoch)-\(final ? "final" : "part").caf")
        do {
            let file = try AVAudioFile(forWriting: url, settings: format.settings)
            for buffer in buffers {
                try file.write(from: buffer)
            }
        } catch {
            return
        }
        captionBusy = true
        let epoch = captionEpoch
        let onDevice = recognizer.supportsOnDeviceRecognition && !captionUsedServer
        captionTask?.cancel()
        let request = SFSpeechURLRecognitionRequest(url: url)
        request.shouldReportPartialResults = false
        request.requiresOnDeviceRecognition = onDevice
        captionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            Task { @MainActor in
                guard let self else { return }
                if epoch == self.captionEpoch {
                    self.captionBusy = false
                }
                try? FileManager.default.removeItem(at: url)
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
                if error != nil, onDevice, !self.captionUsedServer {
                    self.captionUsedServer = true
                    self.captionBusy = false
                    self.recognizeCaptionFile(final: final)
                }
            }
        }
    }

    private func stopEngineOnly() {
        captionTimer?.invalidate()
        captionTimer = nil
        captionTask?.cancel()
        captionTask = nil
        captionBusy = false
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
