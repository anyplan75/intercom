# 행사용(event) 프로필 — 골격만

공연용(`performance`)과 **처음부터 다른 구성**입니다. 지금은 골격·플래그만 두고, 풀 구현은 공연용을 완성한 뒤입니다.

## 지금 동작

- `INTERCOM_PROFILE=event` → `roleTree=false`, `situationRoom=false` 강제
- env로 트리를 켜도 서버가 잠금(경고 로그)
- 입장 역할은 소규모와 같이 `lead`·`crew` 수준만 가정

## 나중에 넣을 것 (스케치)

- 행사 전용 가지/좌석 개념(공연의 음향·조명·무대·영상과 다름)
- 안내·좌석·스태프 채널 등 별도 라벨
- 대회용(`competition` 등)은 **또 다른 프로필**로 시작 — event에 가지를 덧붙이지 않음

## 코드 자리

- 타입: `SiteProfile`, `FEATURE_FLAGS_EVENT_SKELETON`, `featureFlagsFor()`
- 서버: `INTERCOM_PROFILE` (`server/src/config.ts`)
- API: `GET /api/features` → `profile: "event"`
