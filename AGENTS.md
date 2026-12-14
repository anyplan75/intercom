# 스마트인터컴 (intercom) — 에이전트 안내

현장용 WebRTC 음성 인터컴 모노레포입니다.
`types/` + `server/` + `apps/web`(Next.js) + `apps/ios`(SwiftUI) + `apps/android`(Kotlin Compose).

## 먼저 읽을 것

- `전체구조안내서.md` — 폴더·엔드포인트·소켓 이벤트·비밀 이름·주의사항의 원본.

## 실행·검사 (Node.js 20+)

```bash
cp .env.example .env
npm install
npm run build:types
npm run dev:server    # :3100
npm run dev:web       # :3000
npm run typecheck
npm run build
```

확인: `GET /health`, `GET /api/ice-config`, 웹 `http://127.0.0.1:3000`
- iOS: `cd apps/ios && xcodegen generate && open Intercom.xcodeproj` (상세 `apps/ios/README.md`)
- Android: JDK17 + `ANDROID_HOME` 설정 후 `cd apps/android && ./gradlew :app:assembleDebug` (상세 `apps/android/README.md`)

## 꼭 지킬 것

- `.env`·`secrets/` 실값을 커밋하지 않습니다. `apps/android/local.properties`도 커밋하지 않습니다.
- 소켓 이벤트·페이로드는 `@intercom/types`(= `types/src/index.ts`, `server/src/types.ts` 재수출)와 웹·iOS·Android가 **100% 동일**해야 합니다.
- 클라이언트는 `apps/web` · `apps/ios` · `apps/android`입니다.
- 다른 프로젝트 Firebase·n8n 경로를 건드리지 않습니다. 새 자료·자동화에는 `[인터컴]_` 말머리.
- `dist/`·`.next/`·`EXE/`·`node_modules/`·`*.apk`는 커밋하지 않습니다.

## 작업 방식 (Cursor·Devin 공통)

- 시작: 이 파일 → `전체구조안내서.md` → `작업인계.md` → `작업일지.md` 맨 위.
- 코딩은 맥미니 `~/Dev/intercom`에서만 합니다.
- Cursor 브랜치: `cursor/<짧은-설명>-<4자리>`. 끝나면 PR로 `main`에 합칩니다.
- 구조·실행법이 바뀌면 `전체구조안내서.md`·README·인계·일지를 같이 고칩니다.
