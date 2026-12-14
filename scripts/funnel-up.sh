#!/usr/bin/env bash
# 맥미니 Tailscale Funnel — 시그널링(:3100)과 웹(:3000→8443) 공개
# 비밀·토큰 없음. Tailscale 앱 로그인·Funnel 허용이 선행되어야 합니다.
set -euo pipefail

echo "[funnel] signaling :3100 → https://juns-macmini.tail894959.ts.net/"
tailscale funnel --bg http://127.0.0.1:3100

echo "[funnel] web :3000 → https://juns-macmini.tail894959.ts.net:8443/"
tailscale funnel --bg --https=8443 http://127.0.0.1:3000

tailscale funnel status
echo "[funnel] health check..."
curl -fsS "https://juns-macmini.tail894959.ts.net/health"
echo
