#!/usr/bin/env bash
# 맥미니 Tailscale Funnel — 시그널링+웹 정적(:3100)만 HTTPS 443으로 공개
# 비밀·토큰 없음. Tailscale 앱 로그인·Funnel 허용이 선행되어야 합니다.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ ! -f "$ROOT/apps/web/out/index.html" ]]; then
  echo "[funnel] apps/web/out 없음 → npm run build -w @intercom/web 먼저 실행하세요" >&2
  exit 1
fi

# 불안정했던 :8443→:3000 매핑은 끈다
tailscale funnel --https=8443 off >/dev/null 2>&1 || true

echo "[funnel] :3100 (웹+시그널링) → https://juns-macmini.tail894959.ts.net/"
tailscale funnel --bg http://127.0.0.1:3100

tailscale funnel status
echo "[funnel] checks..."
curl -fsS -o /dev/null -w "GET /      %{http_code}\n" "https://juns-macmini.tail894959.ts.net/"
curl -fsS -o /dev/null -w "GET /health %{http_code}\n" "https://juns-macmini.tail894959.ts.net/health"
