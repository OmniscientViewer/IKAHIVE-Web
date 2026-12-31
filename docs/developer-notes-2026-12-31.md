# 개발자 노트 2026-12-31 — WebSub 실사용 확인

이번 집중 개발에서 확인한 사실만 적는다. 수치는 GitHub Actions 실행 기록과 운영 응답에서
측정했다.

## WebSub

- 구독 주제는 이미 정규형이다: `websub.py`의 `TOPIC = "https://www.youtube.com/xml/feeds/videos.xml?channel_id={channel_id}"`.
- 리스 현황: `data/websub-leases.json`에 **150개 채널**, 만료 `2027-01-05T03:44Z`.
  `websub-renew.yml`이 매일 03:00(KST 12:00)에 돌고 최근 5회 모두 success.
- 콜백은 살아 있다: `GET https://www.ikahive.kr/api/youtube-hub` → `400 missing hub.challenge`
  (파라미터 검증까지 도달). 잘못된 `hub.verify_token`은 `403 bad verify token`.
  즉 `WEBSUB_VERIFY_TOKEN`은 기본값이 아니라 실제 비밀값이 설정되어 있다.
- 푸시 → 디스패치 → 수집 경로는 실제로 동작한 기록이 있다: `repository_dispatch` 실행
  (2026-12-27 `Auto sync` success). 허브가 콜백을 부르고 GitHub 디스패치가 성공했다는 뜻이다.
- `auto-sync.yml`의 `websub` 잡이 "skipped"로 보이는 것은 예약 실행(schedule)이기 때문이다.
  이 잡은 `repository_dispatch`에서만 돈다.

## 필요한 환경변수 (현재 값 유지, 교체 금지)

| 이름 | 위치 | 용도 |
| --- | --- | --- |
| `WEBSUB_CALLBACK_URL` | GitHub secrets | `https://www.ikahive.kr/api/youtube-hub` |
| `YOUTUBE_HUB_SECRET` | GitHub secrets | 허브 HMAC 서명 비밀 |
| `WEBSUB_VERIFY_TOKEN` | GitHub secrets | 허브 챌린지 검증 토큰 |
| `IKAHIVE_WEBSUB_FAST` | GitHub variables(선택) | `false`면 디스패치 시 전체 수집 |

추가로 `WEBSUB_DIRECT_TOKEN` + `YOUTUBE_API_KEY`는 직접 워커(`scripts/websub_direct_worker.py`,
`IKAHIVE_DIRECT_WORKER_ENABLED=1`)용이며 선택 사항이다.

## 운영 확인

- 운영 URL `https://www.ikahive.kr/` 200, `app-version.json`의 `sourceCommit`이 배포 커밋과 일치.
- 데이터: contents 18,819 / videos 164 / lives 105 / mv 19, 제외 3,236건은 근거·분류 정책에 따른 차단.
- 테스트: Node 236 pass, Python 444 pass.
- 변경: `tests/on-air.test.mjs`(WebSub 라이브 배너, 2개)를 `npm test`에 연결해 CI가 실제로 돌게 했다.

## 남은 제약

- 허브 리스는 살아 있지만 새 영상 푸시가 최근 며칠 관측되지 않았다. 리스 갱신 성공은 배달 보장이 아니다.
  배달 여부는 다음 신규 업로드 때 `WebSub` 로그와 수집 요약의 `poll: websub` 표시로 확인해야 한다.
- IVE·KiiiKiii 콘텐츠 범위는 이번 작업 대상이 아니다.

## 마감 — 개발 동결 (2026-12-31)

### 배포 상태

- 운영 `https://www.ikahive.kr/` 200. `app-version.json`의 `sourceCommit`이 `6c00f67`로 저장소 HEAD와 일치.
- 최근 커밋 전부 Vercel 상태 success. 미배포 커밋 없음.
- 데이터: contents 18,825 / videos 164 / lives 105.

### 완료

- 24시간 RSS·API 수집, 채널 재점검, 차트 동기화, 분류·근거 정책 유지.
- WebSub 수신 경로(`websub.py`, 직접 워커)와 리스 갱신 유지.

### 보류

- WebSub 푸시 배달은 최근 신규 업로드에서 관측되지 않았다. 리스 갱신 성공은 배달 보장이
  아니므로, 다음 신규 업로드 때 `poll: websub` 표시로 확인한다. 이번 동결 기간에는 설정을
  바꾸지 않는다.

### 향후 과제

1. WebSub 푸시 실배달 확인(신규 업로드 시 로그 1회 점검).
2. IVE·KiiiKiii 콘텐츠 범위는 이번 작업 대상이 아니므로 별도 승인 후 진행.

## 최종 검증 (2026-12-31 14:5xZ)

| 항목 | 결과 |
| --- | --- |
| 운영 사이트 | `https://www.ikahive.kr/` 200, `sourceCommit` = `0c08c52`(저장소 HEAD) |
| 데이터 | contents 18,827 / videos 164 / lives 105, id 중복 0 |
| 분류 | group IVE 15,347 / KiiiKiii 3,279 / 공동 201, bucket 6종 |
| 재생 | 카드 클릭 → 본편 dialog + YouTube 플레이어 생성, 길이·진행바 표시 확인 |
| 자동 수집 | `Auto sync` success, 차트 동기화 success |
| 테스트 | Node 236 / Python 444 |
| Vercel 프로젝트 | `ikahiveweb` 하나뿐. 중복 없음 |
