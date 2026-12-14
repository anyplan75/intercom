# 스마트인터컴 (intercom)

현장용 **WebRTC 음성 인터컴** 모노레포입니다. 시그널링 서버·웹·iOS가 같은 소켓 이벤트 계약을 씁니다.

## 구성

| 경로 | 역할 |
| --- | --- |
| `types/` | `@intercom/types` — 역할·채널·탈리·소켓 이벤트 |
| `server/` | Express + Socket.IO (`/health`, `/api/ice-config`, 룸 시그널링) |
| `apps/web/` | Next.js App Router 웹 인터컴 |
| `apps/ios/` | SwiftUI iOS 16+ 네이티브 |
| `Dockerfile` · `docker-compose.yml` | 서버 컨테이너 |

## 실행 (서버·웹)

```bash
cp .env.example .env
npm install
npm run dev:server   # :3100
npm run dev:web      # :3000
```

## 실행 (iOS)

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd apps/ios
xcodegen generate   # project.yml 변경 시에만
open Intercom.xcodeproj
```

상세: `apps/ios/README.md`

## 문서

- `전체구조안내서.md` — 구조·이벤트·비밀 이름
- `작업인계.md` / `작업일지.md`
- `AGENTS.md`
