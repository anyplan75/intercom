# 스마트인터컴 (intercom) — 에이전트 안내

기기 간 음성·영상 인터컴을 위한 WebRTC 시그널링 모노레포입니다.
1단계는 `types/` + `server/`(Express·Socket.IO)와 Docker·문서입니다. `apps/` 본구현은 2단계입니다.

## 먼저 읽을 것

- `전체구조안내서.md` — 폴더·엔드포인트·소켓 이벤트·비밀 이름·주의사항의 원본. 이 파일과 다르면 안내서가 맞습니다.

## 실행·검사 (Node.js 20+)

```bash
cp .env.example .env   # 필요 시 TURN_* 만 채움, 커밋 금지
npm install
npm run build          # types → server
npm run dev            # 시그널링 서버 (기본 :3100)
npm start              # dist 로 실행
npm run typecheck
```

Docker:

```bash
docker compose up --build
```

확인: `GET /health`, `GET /api/ice-config`

## 꼭 지킬 것

- `.env`·`secrets/` 실값을 스테이징·커밋하지 않습니다. 푸시 전에 `git status`, `git ls-files`로 확인합니다.
- `apps/`에 웹·앱 본구현을 넣지 않습니다(2단계). 자리표시 README만 둡니다.
- 다른 프로젝트 Firebase·n8n 경로를 건드리지 않습니다. 이 저장소 자료·자동화 이름에는 `[인터컴]_` 말머리를 씁니다.
- 빌드 결과(`dist/`, `EXE/`, `node_modules/`)는 커밋하지 않습니다.
- 강제 푸시와 태그 이동을 하지 않습니다.

## 작업 방식 (Cursor·Devin 공통)

- 시작: 이 파일 → `전체구조안내서.md` → `작업인계.md` → `작업일지.md` 맨 위 항목.
- 시작 전에 `git status`와 현재 브랜치를 확인합니다. 커밋하지 않은 변경은 지우거나 덮어쓰지 않습니다.
- 새 작업은 최신 `main`에서 새 브랜치로 합니다. Cursor는 `cursor/<짧은-설명>-<4자리>`, Devin은 `devin/<짧은-설명>`을 씁니다. 끝나면 PR로 `main`에 합칩니다.
- 커밋 메시지는 무엇이 바뀌는지 한 문장으로 씁니다.
- 비밀 값(키, 비밀번호, 토큰, 서버 주소)은 코드·문서·커밋·로그에 쓰지 않습니다. 이름만 적습니다.
- 구조·실행 명령·엔드포인트가 바뀌면 같은 PR에서 `전체구조안내서.md`도 고칩니다.
- 작업을 마치거나 멈출 때 `작업일지.md` 맨 위에 항목을 추가하고 `작업인계.md`를 갱신합니다.
- 기본 작업 기기는 맥미니(`juns-macmini`)입니다. 코딩은 `~/Dev/intercom`에서만 합니다.

## 실행 파일 (EXE 폴더)

- 만든 설치·실행 파일은 `EXE/<기기>/`에 둡니다.
- 파일 이름: `<앱이름>-<기기>-<버전>[-빌드N][-아키텍처].<확장자>`
- `EXE/`는 git에 올리지 않습니다.
