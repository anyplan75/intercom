# 스마트인터컴 — Android 앱 (`apps/android`)

Kotlin · Jetpack Compose · Android 8.0+(API 26).  
소켓 이벤트·방코드·채널·역할·탈리·호출·STT·PTT는 `@intercom/types` / iOS / 웹과 동일합니다.

## 요구 사항

- JDK 17+
- Android SDK (compileSdk 35)
- 시그널링 서버 실행 중 (`npm run dev:server`)

## 빌드 (맥미니)

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
cd /Users/anyplan/Dev/intercom/apps/android
# local.properties: sdk.dir + (배포) intercom.signaling.url
./gradlew :app:assembleDebug
```

입장 화면은 방 번호·초대 비번 중심입니다. 서버 URL은 BuildConfig(`intercom.signaling.url`) 또는 Debug `127.0.0.1:3100`, 수동은 「고급 설정」만.

APK: `app/build/outputs/apk/debug/app-debug.apk`

Android Studio가 있으면:

```bash
open -a "Android Studio" /Users/anyplan/Dev/intercom/apps/android
```

## 의존성

| 라이브러리 | 용도 |
| --- | --- |
| `io.getstream:stream-webrtc-android` | WebRTC |
| `io.socket:socket.io-client` | 시그널링 |
| `com.google.zxing:core` | QR 생성 |

## 권한·서비스

- `RECORD_AUDIO`, `BLUETOOTH_CONNECT`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS`, `VIBRATE`
- `IntercomForegroundService` (microphone FGS)
- `FLAG_KEEP_SCREEN_ON`
- `AudioManager.MODE_IN_COMMUNICATION`

## QR

`intercom://join?room=XXXX` — `MainActivity` deep link가 방 번호를 입장 화면에 채웁니다.

## 통합 테스트

모노레포 공통 체크리스트: `/Users/anyplan/Dev/intercom/docs/통합테스트체크리스트.md`
