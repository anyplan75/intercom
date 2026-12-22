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

앱을 다시 켜도 이전 선택을 기억하지 않습니다. 안드로이드 폰은 게스트로만 입장하고, 태블릿만 총괄 또는 게스트를 고릅니다. 게스트는 초대 비밀번호·QR·문자 링크입니다. 태블릿 설정의 팀 구성은 데스크톱과 같고, 폰은 로그인만 합니다. 연결 주소는 BuildConfig(`intercom.signaling.url`) 또는 Debug 기본값에만 두고, 시작 화면과 입장 화면에는 나오지 않습니다.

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
| `com.journeyapps:zxing-android-embedded` | QR 스캔 |

## 권한·서비스

- `RECORD_AUDIO`, `CAMERA`, `BLUETOOTH_CONNECT`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS`, `VIBRATE`
- `IntercomForegroundService` (microphone FGS)
- `FLAG_KEEP_SCREEN_ON`
- `AudioManager.MODE_IN_COMMUNICATION`

## QR

문자·QR 링크 `/?k=비밀번호` 또는 `intercom://join?k=비밀번호` — `MainActivity`가 비밀번호를 입장 화면에 채웁니다. 주소는 화면에 쓰지 않습니다.

## 통합 테스트

모노레포 공통 체크리스트: `/Users/anyplan/Dev/intercom/docs/통합테스트체크리스트.md`
