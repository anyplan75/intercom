#!/usr/bin/env bash
# 인터컴 시그널링(+웹 정적) LaunchAgent 설치 — KeepAlive로 :3100 유지
set -euo pipefail
ROOT="/Users/anyplan/Dev/intercom"
PLIST="$HOME/Library/LaunchAgents/com.anyplan.intercom-server.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cp -f "$ROOT/scripts/com.anyplan.intercom-server.plist" "$PLIST" 2>/dev/null || true
# Prefer repo-managed plist if present; else write
if [[ ! -f "$ROOT/scripts/com.anyplan.intercom-server.plist" ]]; then
  cat > "$PLIST" <<'PL'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.anyplan.intercom-server</string>
  <key>ProgramArguments</key>
  <array><string>/Users/anyplan/Dev/intercom/scripts/run-server.sh</string></array>
  <key>WorkingDirectory</key><string>/Users/anyplan/Dev/intercom/server</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/intercom-server-launchd.log</string>
  <key>StandardErrorPath</key><string>/tmp/intercom-server-launchd.err</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>PORT</key><string>3100</string>
  </dict>
</dict>
</plist>
PL
else
  cp -f "$ROOT/scripts/com.anyplan.intercom-server.plist" "$PLIST"
fi
launchctl bootout "gui/$(id -u)/com.anyplan.intercom-server" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl print "gui/$(id -u)/com.anyplan.intercom-server" | head -20
curl -fsS http://127.0.0.1:3100/health
echo
