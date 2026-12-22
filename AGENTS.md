# 스마트인터컴 (intercom) — 에이전트 안내

현장용 WebRTC 음성 인터컴 모노레포입니다.
`types/` + `server/` + `apps/web`(Next.js) + `apps/ios`(SwiftUI) + `apps/android`(Kotlin Compose) + `apps/desktop`(Electron 맥·윈도우).

## 먼저 읽을 것

- `전체구조안내서.md` — 폴더·엔드포인트·소켓 이벤트·비밀 이름·주의사항의 원본.
- `.cursor/rules/app-protection.mdc` — 전역 앱 보호·서버 분리 절대 규칙.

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

확인: `GET /health`, `POST /api/host`(호스트·총괄), `POST /api/login`(이름·전화·비밀번호), `POST /api/join-token`(이름·전화·비밀번호 입장), `GET /api/ice-config?joinToken=…`, 웹 `http://127.0.0.1:3000`
- iOS: `cd apps/ios && xcodegen generate && open Intercom.xcodeproj` (상세 `apps/ios/README.md`)
- Android: JDK17 + `ANDROID_HOME` 설정 후 `cd apps/android && ./gradlew :app:assembleDebug` (상세 `apps/android/README.md`)
- TURN(선택): `.env`에 `TURN_*` 채운 뒤 `bash scripts/turn-up.sh` (`docker compose --profile turn`)

## 네트워크·주소 (짧게)

- **내부 LAN**: 같은 Wi-Fi면 시그널링 자동 감지, 음성은 STUN/host로 대개 충분.
- **외부**: Funnel(HTTPS 시그널링) + coturn TURN(3478 음성 중계).
- **주소 비노출**: UI에 방 번호·Funnel/LAN URL을 넣지 않음. 앱을 열거나 다시 켜면 패드·맥·윈도우는 총괄 또는 게스트를 고름. 폰은 게스트만. 게스트는 이름·전화번호·비밀번호. QR·문자 링크는 방을 고르는 보조. Funnel은 빌드 기본값만.

## 꼭 지킬 것

- `.env`·`secrets/` 실값을 커밋하지 않습니다. `apps/android/local.properties`도 커밋하지 않습니다.
- 소켓 이벤트·페이로드는 `@intercom/types`(= `types/src/index.ts`, `server/src/types.ts` 재수출)와 웹·iOS·Android·Electron이 **100% 동일**해야 합니다.
- 클라이언트는 `apps/web` · `apps/ios` · `apps/android` · `apps/desktop`(Electron)입니다.
- 다른 프로젝트 Firebase·n8n 경로를 건드리지 않습니다. 새 자료·자동화에는 `[인터컴]_` 말머리.
- `dist/`·`.next/`·`EXE/`·`node_modules/`·`*.apk`는 커밋하지 않습니다.
- 전역 앱 보호·서버 분리·배포 보안은 `.cursor/rules/app-protection.mdc`(Grok Build Master Rules)를 절대 규칙으로 따른다.

## 전역 앱 보호 및 아키텍처 절대 규칙

요약(원문: `.cursor/rules/app-protection.mdc`):

1. **클라이언트**에는 UI·입력·로컬 하드웨어(WebRTC/마이크 등)만. 핵심 알고리즘·프리셋·비즈 로직·API 키는 **서버 API**.
2. 오프라인은 **최소 폴백**만 로컬. 상용구·기능 플래그는 `/api/presets/*`·`/api/features` + TTL 캐시.
3. 입장·ICE는 **join-token** 필수. 호스트는 `POST /api/host`로 세션을 열고(총괄), 서버가 초대 비밀번호를 만듦. 참가자는 **이름·전화번호·비밀번호**로 `POST /api/join-token`. 서버가 그 조합을 확인한다. 자막 로그는 관리자·구매자만.
4. 배포 빌드: 웹 소스맵 OFF·removeConsole, Android R8 minify/shrink, iOS `print`는 `#if DEBUG`, Docker `.map` 미배포.
5. peerId는 Keychain / EncryptedSharedPreferences(웹은 난독 래핑). CORS 상용 화이트리스트(`CORS_ORIGIN`).
6. LICENSE(Proprietary)·NOTICE(서드파티)·주요 소스 저작권 헤더 유지.
7. **WebRTC 메시 토폴로지(Host/가지) 정책의은 클라 실행이 불가피 — 서버 지시형 이전은 후속 설계(별도 승인).

## 작업 방식 (Cursor·Devin 공통)

- 시작: 이 파일 → `전체구조안내서.md` → `작업인계.md` → `작업일지.md` 맨 위.
- 코딩은 맥미니 `~/Dev/intercom`에서만 합니다.
- Cursor 브랜치: `cursor/<짧은-설명>-<4자리>`. 끝나면 PR로 `main`에 합칩니다.
- 구조·실행법이 바뀌면 `전체구조안내서.md`·README·인계·일지를 같이 고칩니다.
