# 스마트인터컴 — 데스크톱 (Electron)

구매자·총괄·상황실·감독용 **맥·윈도우 콘솔**입니다.  
웹 클라이언트(`apps/web`)를 Electron으로 감쌉니다. 초대·공연 역할 트리·상황실 UI는 웹과 **동일**합니다. 이름·전화번호·비밀번호 로그인, 총괄·감독 팀 구성, 역할별 메시지 범위도 웹과 같습니다. 윈도우·맥 Electron에서는 총괄 또는 게스트를 고를 수 있습니다.

## 시그널링 URL

- UI 기본은 **숨김** (방 번호·연결 주소 없음). 데스크톱을 켜거나 다시 켜면 이름·전화번호·비밀번호로 로그인한 뒤 총괄 또는 게스트를 고릅니다. 이전 선택은 기억하지 않습니다. 게스트는 비밀번호·QR·문자 링크. 총괄·감독은 설정의 **팀 구성**에서 이름·전화번호·역할을 넣습니다. 총괄은 전원, 감독은 자기 분야 팀원만 넣습니다. 시작 화면과 입장 화면에 고급 설정이나 주소 입력칸이 없습니다.
- 앱 기본 시작 주소는 Funnel(시그널링+웹 같은 출처)이며 `default-config.json`의 `startUrl`에만 둡니다. 주소 값은 이 문서에 적지 않습니다.
- **bundle id**: `com.anyplan.intercom.desktop` (TestFlight/Catalyst `com.anyplan.intercom` 과 분리 — 메뉴바 이름이 Intercom이어도 다른 앱).
- 덮어쓰기:
  - 환경변수 `INTERCOM_DESKTOP_URL`
  - 사용자 설정 `~/Library/Application Support/Intercom/desktop-config.json` 의 `startUrl`
  - 실행 인자 `--local` 또는 `INTERCOM_DESKTOP_LOCAL=1` → 번들 `web-out` 로컬 서버 (LAN·오프라인 UI). 이 경우 CORS 때문에 Funnel API는 막힐 수 있으니, 같은 LAN 시그널링은 빌드·설정 파일로만 맞춥니다. 화면에서 주소를 입력하지 않습니다.

## 개발 실행

저장소 루트에서:

```bash
npm install
npm run build:web          # apps/web/out (번들용)
npm run dev:desktop        # Electron (기본 Funnel URL)
npm run dev:desktop:local  # 번들 out 로컬 서버
```

## 빌드

```bash
# 맥 (이 Mac에서 검증)
npm run dist:desktop:mac
# 산출: apps/desktop/dist/스마트인터컴-맥-0.1.0-arm64.dmg
# 복사 관례: EXE/맥/

# 윈도우 (맥에서 크로스빌드 — wine 없으면 nsis 실패할 수 있음)
npm run dist:desktop:win
# 실패 시 dir만: npm run dist:desktop:win:dir
# 산출: apps/desktop/dist/스마트인터컴-윈도우-0.1.0-x64.exe (또는 unpacked)
# 복사 관례: EXE/윈도우/
```

Windows 서명·설치본이 이 Mac에서 안 되면 `scripts/package-desktop.sh`와 이 README만으로 윈도우 PC에서 같은 명령을 돌리면 됩니다.

## Drive 업로드 관례

부모 폴더 `1JUNCxC--9LVJhE8vFO2GQiey77wCACGN` 아래에  
`스마트인터컴-맥-0.1.0` / `스마트인터컴-윈도우-0.1.0` 폴더를 만들고 산출물을 넣습니다.  
용량이 크면 `part_000` 분할 + `JOIN` README(안드로이드와 동일 관례).
