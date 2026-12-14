# 스마트인터컴 (intercom)

기기끼리 바로 통화하는 **WebRTC 인터컴**용 시그널링 서버와 공유 타입 모노레포입니다.

## 1단계 범위 (현재)

| 경로 | 역할 |
| --- | --- |
| `types/` | 서버·클라가 같이 쓰는 TypeScript 타입 (`@intercom/types`) |
| `server/` | Express + Socket.IO 시그널링 (`/health`, `/api/ice-config`) |
| `Dockerfile` · `docker-compose.yml` | 서버 컨테이너 |
| `apps/` | **자리만** — 본구현은 2단계 |

## 바로 실행

```bash
cp .env.example .env
npm install
npm run dev
```

- 상태: `http://127.0.0.1:3100/health`
- ICE 설정: `http://127.0.0.1:3100/api/ice-config`

Docker: `docker compose up --build`

## 문서

- `전체구조안내서.md` — 구조·이벤트·비밀 이름·주의사항
- `작업인계.md` — 지금 할 일
- `작업일지.md` — 지난 작업
- `AGENTS.md` — 에이전트 규칙

비밀 값은 `.env` / `secrets/`에만 두고 깃에 올리지 마세요.
