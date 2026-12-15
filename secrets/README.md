# secrets — 비밀 파일

이 폴더에는 서버·TURN·배포에 쓰는 **암호·열쇠 파일**만 둡니다.
값은 깃에 올리지 않습니다(`.gitignore`로 막혀 있습니다).

## 넣을 수 있는 것 (이름만)

1. TURN 공유 비밀(`TURN_SECRET`) — 실제 값은 루트 `.env`에만. coturn은 `docker compose --profile turn` / `scripts/turn-up.sh`
2. 나중에 TLS 인증서·배포 키가 생기면 이 폴더에만 둡니다

루트 `.env.example`을 복사해 `.env`를 만들고 값을 채운 뒤, `.env`는 절대 커밋하지 마세요.  
관련 경로: `.env`, `docker-compose.yml`, `docker/coturn/entrypoint.sh`, `scripts/turn-up.sh`
