# 스마트인터컴 (intercom)

현장용 **WebRTC 음성 인터컴** 모노레포입니다. 시그널링 서버·웹·iOS·Android·데스크톱이 같은 소켓 이벤트 계약을 씁니다.

## 구성

| 경로 | 역할 |
| --- | --- |
| `types/` | `@intercom/types` — 역할·채널·탈리·소켓 이벤트 |
| `server/` | Express + Socket.IO (`/health`, `/api/ice-config`, 룸 시그널링) |
| `apps/web/` | Next.js App Router 웹 인터컴 |
| `apps/ios/` | SwiftUI iOS 16+ 네이티브 |
| `apps/android/` | Kotlin Compose Android 8.0+(API 26) |
| `apps/desktop/` | Electron 맥·윈도우 콘솔 (웹 셸) |
| `Dockerfile` · `docker-compose.yml` | 서버 컨테이너 |

## 실행 (서버·웹)

```bash
cp .env.example .env
npm install
npm run dev:server   # :3100
npm run dev:web      # :3000
```

집·외부: `npm run build -w @intercom/web` 후 서버 `:3100`이 웹 정적 파일도 같이 제공합니다. Tailscale Funnel은 `:3100`만 공개합니다. 상세는 `전체구조안내서.md` §8-1.
웹·서버 URL: `https://juns-macmini.tail894959.ts.net`

## 실행 (iOS)

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd apps/ios
xcodegen generate   # project.yml 변경 시에만
open Intercom.xcodeproj
```

상세: `apps/ios/README.md`

## 실행 (Android)

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
cd apps/android
./gradlew :app:assembleDebug
```

상세: `apps/android/README.md` · 통합 테스트: `docs/통합테스트체크리스트.md`

## 실행 (데스크톱 · 맥·윈도우)

```bash
npm run build:web
npm run dist:desktop:mac   # EXE/맥/*.dmg · .app
npm run dist:desktop:win   # EXE/윈도우/*-setup.exe · *-portable.exe (맥에서 크로스빌드 가능)
```

상세: `apps/desktop/README.md`

## 문서

- `전체구조안내서.md` — 구조·이벤트·비밀 이름
- `작업인계.md` / `작업일지.md`
- `AGENTS.md`
