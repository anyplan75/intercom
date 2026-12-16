#!/usr/bin/env bash
# coturn(TURN) 기동 — Funnel과 병행. 비밀 값은 출력하지 않음.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "[turn] .env 없음 → cp .env.example .env 후 TURN_SECRET·TURN_URLS 채우세요" >&2
  exit 1
fi

# shellcheck disable=SC1091
set -a
# 값 에코 없이 로드
source .env
set +a

if [[ -z "${TURN_SECRET:-}" ]]; then
  echo "[turn] TURN_SECRET 이 비어 있습니다. openssl rand -hex 32 로 만든 뒤 .env 에 넣으세요." >&2
  exit 1
fi
if [[ -z "${TURN_URLS:-}" ]]; then
  echo "[turn] TURN_URLS 가 비어 있습니다. 예: turn:호스트:3478?transport=udp,turn:호스트:3478?transport=tcp" >&2
  exit 1
fi

chmod +x docker/coturn/entrypoint.sh 2>/dev/null || true
echo "[turn] docker compose --profile turn up -d coturn"
docker compose --profile turn up -d coturn
echo "[turn] 시그널링 서버를 재시작해 ice-config 에 TURN 이 붙는지 확인하세요."
echo "[turn] 확인: join-token 받은 뒤 GET /api/ice-config?joinToken=… (iceServers 에 turn: URL)"
