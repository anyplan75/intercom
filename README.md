# 스마트인터컴 (intercom)

현장용 **WebRTC 음성 인터컴** 모노레포입니다. 시그널링 서버와 웹 클라이언트가 같은 소켓 이벤트 계약을 씁니다.

## 구성

| 경로 | 역할 |
| --- | --- |
| `types/` | `@intercom/types` — 역할·채널·탈리·소켓 이벤트 |
| `server/` | Express + Socket.IO (`/health`, `/api/ice-config`, 룸 시그널링) |
| `apps/web/` | Next.js App Router 웹 인터컴 |
| `Dockerfile` · `docker-compose.yml` | 서버 컨테이너 |

## 실행

터미널 2개(또는 백그라운드)로 서버와 웹을 함께 띄웁니다.

```bash
cp .env.example .env
npm install

# 1) 시그널링 서버 :3100
npm run dev:server

# 2) 웹 :3000
npm run dev:web
```

브라우저: `http://127.0.0.1:3000`  
서버 확인: `http://127.0.0.1:3100/health` · `http://127.0.0.1:3100/api/ice-config`

프로덕션 빌드:

```bash
npm run build
npm start          # 서버
npm run start:web  # 웹
```

Docker(서버만): `docker compose up --build`

웹 서버 URL 기본값은 **현재 호스트:3100** 입니다. `apps/web/.env.example`의 `NEXT_PUBLIC_SIGNALING_URL`로 바꿀 수 있습니다.

## 문서

- `전체구조안내서.md` — 구조·이벤트·비밀 이름
- `작업인계.md` / `작업일지.md`
- `AGENTS.md`

비밀 값은 `.env` / `secrets/`에만 두고 깃에 올리지 마세요.
