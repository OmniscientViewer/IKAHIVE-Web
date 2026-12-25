# IKAHIVE NEXT 운영 및 배포 검증

이 문서는 Phase 6의 웹 배포 절차다. 기존 ARCHITECTURE_LOCK.md와 AGENTS.md가 우선한다. Android 네이티브 코드, APK, 데이터, 수집기, 아이콘 및 디자인은 이 단계에서 변경하지 않는다.

## 개발·검증

테스트한 환경은 Node 24 / npm 11이다. CI는 Node 24를 사용한다. Vercel 프로젝트의 Node 버전도 배포 전에 확인한다. 의존성은 package-lock.json 기준으로 설치한다.

```sh
npm ci
npm run data:status
npm run build
npm run test:http
```

- `npm run data:status`: 전체 원본 및 카탈로그 ID·제목·중복·누락·기본 구조를 읽기 전용으로 검사한다. 실패 시 종료 코드가 0이 아니다. 날짜·fallback은 파일에 기록된 상태이며 실제 Actions의 마지막 실행 성공 여부가 아니다.
- `npm run build`: 타입 검사 → 전체 회귀 테스트 → Next 프로덕션 빌드. 앞 단계 실패 시 빌드를 실행하지 않는다. Vercel의 저장소 설정에도 이 명령을 명시했다.
- `npm run test:http`: 생성된 빌드를 임시 로컬 포트에서 실행하고 manifest, 홈 HTML 및 보안 헤더를 PC / 모바일 / Android 앱 UA로 확인한 다음 서버를 종료한다.
- `.github/workflows/web-validation.yml`: PR, 웹 소스/검증 설정 변경, 수동 실행에 대해 위 검사를 수행한다. 5분마다 실행되는 데이터 수집 자체에는 새 검증 워크플로를 추가하지 않았다. 별도 유료 서비스는 도입하지 않았다. 실제 Actions 사용량은 저장소 계정에서 확인해야 한다.
- GitHub의 필수 상태 검사 및 Vercel 프로젝트 연결/환경은 이 저장소 밖의 설정이다. 실제 계정에서 확인 전에는 활성화된 것으로 판단하지 않는다.

## 배포 직전 확인 (자동 검증과 별도)

1. 새 브랜치에서 작업하고 데이터 자동 수집 커밋을 포함한 최신 원격 소스를 먼저 확인한다. 원본 JSON을 이전 스냅샷으로 덮어쓰지 않는다.
2. 빌드·HTTP 검증 통과 후 프리뷰 환경에서 PC / 모바일 웹의 6대 탭, 그룹·멤버, 검색·페이지 이동, 영상 선택 및 수동 이전/다음, 나중에 보기·시청 기록, 일반 영상 댓글 입력·삭제, 원본 영상 보기 링크를 실제 브라우저로 확인한다.
3. Windows Chrome/Edge가 있는 검증 환경에서 `IKAHIVE_BASE_URL`을 프리뷰 URL로 설정하고 `npm run test:e2e`를 수행한다. UA 검사는 실기기 검사를 대체하지 않는다.
4. Android 1.2 APK의 운영 주소가 고정된 경우에는 프리뷰에서 APK 자체를 시험할 수 없으므로, 사전 검증을 통과했다고 표시하지 않는다. 사용자와 별도의 안전한 테스트 방식을 정한다. 실기기에서 시작 화면, 실제 영상 터치/재생, 뒤로가기, 회전, PiP 및 장시간 사용을 확인한다.
5. 정상 운영 커밋과 현재 자동 수집 데이터를 확인한 뒤 사용자 승인에 따라 최종 배포한다. 배포 후 운영 URL에서 위 항목을 다시 확인한다.

## 자동 수집 확인

기존 auto-sync, update-videos, sync-charts, sync-mv-views 워크플로의 개별 실행 기록과 오류 로그를 GitHub Actions에서 확인한다. 날짜가 오래된 데이터 또는 fallback 경고는 실제 원인을 보고 확인할 때까지 최신으로 표기하지 않는다. 수집기를 임의로 재실행하거나 데이터를 자동 삭제하지 않는다.

## 재생 시간 (duration)

- 유일한 출처는 YouTube Data API `videos.list`의 `contentDetails.duration`이다. `PT#H#M#S`를 정수 초로 변환해 저장하며, 추정·반올림·RSS 값은 쓰지 않는다.
- 레코드에는 `duration`, `duration_state`(`verified`/`live`/`upcoming`/`unavailable`), `duration_source`, `duration_verified_at`이 함께 저장된다. 배지는 `duration_state`가 `verified`일 때만 표시한다.
- `live`·`upcoming`은 배지를 숨기되 직전 검증값을 `duration_last_verified`에 남긴다. 조회 실패(transient)나 API 키 부재, 쿼터 소진 시에는 저장된 값을 그대로 유지하고 `duration_check_failed_at`만 기록한다. 값을 추정해 채우지 않는다.
- 수집 직후 `python youtube_duration.py --apply`가 실행되며, 실패해도 마지막 검증값이 유지된 채 커밋된다. 상태는 `python youtube_duration.py --audit`로 확인한다.
- `catalog.json`의 배지 값은 `contents.json`·`videos.json`·`youtube_lives.json`과 항상 일치해야 한다(`tests/duration-coverage.test.mjs`).

## 복구

- 최초 감사 운영 기준: `f70a88a`.
- 이후 작업 기준: 공개 스냅샷 `4d8c72f` (로컬 복제본 `d2e79c7`), Phase 3.5-A `90e51dc`, Phase 3.5-B `f77e394`, Phase 3.5-C `3fbf070`, Phase 4 `83f8bd8`.
- 각 변경은 개별 커밋으로 유지한다. 배포된 웹 변경에 문제가 발생하면 마지막 정상 **웹 코드**를 기준으로 문제가 있는 변경만 revert하고 최신 수집 데이터가 보존되는지 diff 확인 후 재검증한다. 운영 저장소를 통째로 과거 커밋으로 reset하거나 force push하지 않는다.
- 자동 검증 실패, 신규 데이터 손상, PC 회귀, 실제 앱 터치 불능은 배포 보류 조건이다. Android의 네이티브 문제는 별도 Phase 5로 관리한다.


## 2026.12.23 Music 서비스 종료 및 개인 콘텐츠

- 백업: `backup/music-retirement-2026-12-23` (원본 커밋 `55cb93af740827be9910d885d98d4d1620a0d328`). 음악 원본, PC 확장 데이터, 공식 커버 및 차트·MV 자료를 유지한다. Chart & Awards의 기존 수집/추이 기능을 중단하지 않는다.
- 공식 개인 채널: [가을의 온도](https://www.youtube.com/channel/UCEfXdXf6rDt-X59JjrpeenA), [따라해볼레이](https://www.youtube.com/channel/UC4ZF3-w9ENwXTczPPZG6fng).
- `data/personal-contents.json`은 공식 영상 ID 및 공개일이 확인된 레코드만 담는 추가 스냅샷이다. 기존 아카이브의 공식 채널 레코드도 멤버 재생목록에서 열람한다. 중복 영상 ID를 생성하지 않으며 기존 게스트 멤버/그룹 기록을 유지한다.
- 수동 전체 보강: `python scripts/sync_personal_contents.py` (yt-dlp 설치 필요). 공식 채널의 /videos, /shorts 탭과 상세 공개일/채널 ID를 대조한다. 영상/음원 파일은 다운로드하지 않는다. 접근 제한 또는 일부 실패 시 기존 스냅샷을 보존한다. 성공한 검증 항목만 포함하며, 결과는 검토용 PR에서 확인한다.
- 초기 검토 스냅샷: 공개일 확인 6개 신규 영상. 기존 공식 채널 영상 4개는 기존 데이터로 연결한다. 전체 회차의 날짜/한국어 제목 대조는 미완료이며 YouTube 접근 제한이 해소된 뒤 보강해야 한다.
