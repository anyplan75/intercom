#!/usr/bin/env bash
# 스마트인터컴 데스크톱 패키징 — 맥 dmg / 윈도우 exe(크로스 가능 시)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

VERSION="$(node -p "require('./apps/desktop/package.json').version")"
echo "==> 웹 정적 빌드 (번들용 out)"
npm run build:types
npm run build:web

echo "==> 데스크톱 의존성"
npm install -w @intercom/desktop

PLATFORM="${1:-all}"
mkdir -p "EXE/맥" "EXE/윈도우"

if [[ "$PLATFORM" == "mac" || "$PLATFORM" == "all" ]]; then
  echo "==> macOS dmg/zip"
  npm run dist:mac -w @intercom/desktop
  # 산출물을 EXE 관례 폴더로 복사 (git 제외)
  # macOS는 한글 파일명이 NFD일 수 있어 Python으로 NFC 정규화 복사
  python3 - <<PY
import os, shutil, unicodedata
src, dst, ver = "apps/desktop/dist", "EXE/맥", "${VERSION}"
os.makedirs(dst, exist_ok=True)
for name in os.listdir(src):
    nfc = unicodedata.normalize("NFC", name)
    if nfc.startswith("스마트인터컴-맥-") and (nfc.endswith(".dmg") or nfc.endswith(".zip")):
        shutil.copy2(os.path.join(src, name), os.path.join(dst, nfc))
        print(f"  copied {nfc} → EXE/맥/")
for sub in ("mac-arm64", "mac"):
    base = os.path.join(src, sub)
    if not os.path.isdir(base):
        continue
    for name in os.listdir(base):
        if unicodedata.normalize("NFC", name).endswith(".app"):
            app_dst = os.path.join(dst, f"스마트인터컴-맥-{ver}-arm64.app")
            if os.path.exists(app_dst):
                shutil.rmtree(app_dst)
            shutil.copytree(os.path.join(base, name), app_dst)
            print(f"  copied .app → {app_dst}")
PY
fi

if [[ "$PLATFORM" == "win" || "$PLATFORM" == "all" ]]; then
  echo "==> Windows (크로스빌드 시도)"
  if npm run dist:win -w @intercom/desktop; then
    python3 - <<'PY'
import os, shutil, unicodedata
src, dst = "apps/desktop/dist", "EXE/윈도우"
os.makedirs(dst, exist_ok=True)
for name in os.listdir(src):
    nfc = unicodedata.normalize("NFC", name)
    if nfc.startswith("스마트인터컴-윈도우-") and (
        nfc.endswith(".exe") or nfc.endswith(".zip") or nfc.endswith(".msi")
    ):
        shutil.copy2(os.path.join(src, name), os.path.join(dst, nfc))
        print(f"  copied {nfc} → EXE/윈도우/")
PY
  else
    echo "!! nsis/portable 실패 — dir 언팩만 시도"
    npm run dist:win:dir -w @intercom/desktop || {
      echo "Windows 크로스빌드 불가. 윈도우 PC에서 이 스크립트를 다시 실행하세요:"
      echo "  bash scripts/package-desktop.sh win"
      exit 0
    }
    echo "  win-unpacked: apps/desktop/dist/win-unpacked (설치본 exe 아님 — 윈도우에서 dist:win 재실행)"
  fi
fi

echo "==> 완료. 산출: apps/desktop/dist/ 및 EXE/"
ls -la apps/desktop/dist 2>/dev/null || true
