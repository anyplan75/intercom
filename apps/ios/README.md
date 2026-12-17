# 스마트인터컴 — iOS 앱 (`apps/ios`)

SwiftUI · iOS 16+ 네이티브 클라이언트입니다. 소켓 이벤트·페이로드는 `@intercom/types` / `server/src/types.ts` 와 동일합니다.

## Xcode에서 열기

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd /Users/anyplan/Dev/intercom/apps/ios
xcodegen generate
open Intercom.xcodeproj
```

또는 Finder에서 `Intercom.xcodeproj`를 더블클릭합니다.

## 의존성 (SPM)

Xcode가 프로젝트를 열면 자동으로 해석합니다.

| 패키지 | URL | 용도 |
| --- | --- | --- |
| SocketIO | https://github.com/socketio/socket.io-client-swift | 시그널링 |
| WebRTC | https://github.com/stasel/WebRTC.git | Google WebRTC 바이너리 |

`project.yml` 또는 참고용 `Package.swift`에 버전이 적혀 있습니다.

## Info.plist 권한

- `NSMicrophoneUsageDescription` — 마이크
- `NSCameraUsageDescription` — QR 스캔
- `NSSpeechRecognitionUsageDescription` — 음성 자막
- `UIBackgroundModes` = `audio` — 백그라운드 오디오
- 앱을 다시 켜도 이전 선택을 기억하지 않음. 아이폰은 게스트로만 입장. 아이패드·맥은 총괄 또는 게스트를 고름. 게스트는 비밀번호·QR·`?k=` 링크. 방 번호는 화면에 없음.

## 실행 전 준비

1. 맥미니에서 시그널링 서버 실행: `cd /Users/anyplan/Dev/intercom && npm run dev:server`
2. Xcode 타깃 Signing & Capabilities에서 Team 선택
3. 서버 URL은 UI에 기본 노출하지 않습니다. Debug는 `127.0.0.1:3100`, 배포는 `config/Team.xcconfig`의 `INTERCOM_SIGNALING_URL`. 필요할 때만 입장 화면 「고급 설정」
4. 실기기 LAN 테스트는 고급 설정에 `http://<맥미니-IP>:3100` (평소엔 빌드 설정 권장)

## 빌드 (CLI)

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd /Users/anyplan/Dev/intercom/apps/ios
xcodegen generate
xcodebuild -scheme Intercom -destination 'generic/platform=iOS Simulator' -configuration Debug build CODE_SIGNING_ALLOWED=NO
```

## Mac (TestFlight · Catalyst)

- 맥 TF는 **Mac Catalyst** 빌드(`SUPPORTS_MACCATALYST`). 실기기 아이폰 앱과 공존(기기가 다름).
- 같은 bundle id로 맥에 Designed-for-iPhone(iOS) 앱이 있으면 Catalyst 설치 시 “아이폰 앱을 지우라”가 뜸 → **맥에 깔린 iPhone 복사본만** 지우면 됨(실기기 iPhone 아님).
- 내부 그룹은 `iosBuildsAvailableForAppleSiliconMac=false` 권장(재충돌 방지).
- Electron 맥 DMG는 TestFlight에 올리지 않습니다. Dev Electron `Intercom.app`도 같은 bundle id라 TF 설치 전 종료.

## 주요 파일

- `Services/AudioSessionManager.swift` — playAndRecord / voiceChat / BT·스피커 / IdleTimer / NWPathMonitor
- `Services/WebRTCManager.swift` — Host 우선 메시, 볼륨·뮤트, 레벨 미터
- `Services/SpeechRecognizerManager.swift` — ko-KR, 텍스트 폴백
- `Services/SignalingClient.swift` / `IntercomController.swift` — 소켓·세션
- `Views/` — 다크 UI, 채널, ALL-CALL, 탈리, 참가자, QR, PTT
- 아이폰: `RoomView` 세로 한 손 UI. 채널별 상용구는 `PhoneMacroStore`(기기 로컬). 맥 Catalyst 화면과 파일을 섞지 않음

## QR

`intercom://join?room=XXXX` 형식을 생성합니다. 앱의 `onOpenURL`이 `room`을 읽어 입장 화면에 채웁니다. 웹과 공유하려면 웹 URL `https://…/?room=XXXX`를 QR에 넣도록 현장 배포 시 수정하면 됩니다.
