#!/bin/bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
ROOT="/Users/anyplan/Dev/intercom"
cd "$ROOT/server"
# Load root .env if present (no secrets printed)
set -a
[[ -f "$ROOT/.env" ]] && . "$ROOT/.env"
set +a
export PORT="${PORT:-3100}"
exec /usr/local/bin/node "$ROOT/server/dist/index.js"
