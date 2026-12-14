#!/usr/bin/env bash
# Tailscale Funnel — :3100(웹 정적+시그널링) → HTTPS 443
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ ! -f "$ROOT/apps/web/out/index.html" ]]; then
  echo "[funnel] apps/web/out 없음 → npm run build -w @intercom/web" >&2
  exit 1
fi
# :3100 살아 있는지
if ! curl -fsS -m 3 http://127.0.0.1:3100/health >/dev/null; then
  echo "[funnel] :3100 down → bash scripts/install-launchd-server.sh 먼저" >&2
  exit 1
fi
tailscale funnel --https=8443 off >/dev/null 2>&1 || true
echo "[funnel] :3100 → https://juns-macmini.tail894959.ts.net/"
tailscale funnel --bg http://127.0.0.1:3100
tailscale funnel status
curl -fsS -o /dev/null -w "GET /      %{http_code}\n" "https://juns-macmini.tail894959.ts.net/"
curl -fsS -o /dev/null -w "GET /health %{http_code}\n" "https://juns-macmini.tail894959.ts.net/health"
