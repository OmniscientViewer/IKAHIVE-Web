<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Working notes

- `npm run check` = `tsc --noEmit` + 135 node tests; `npm run test:e2e` needs `CHROME_NO_SANDBOX=1` in this container (Chromium cannot use its sandbox here).
- TS modules under `app/` are tested from `tests/*.test.mjs` with `registerHooks` (see `tests/personal-playlists.test.mjs`), so `app/*.ts` stays import-safe in Node.
- Archive data is refreshed by `.github/workflows/update-videos.yml`. Discovery is **YouTube Data API first** (`youtube_api.py` + `api_collect.py`): official channel uploads playlists, the shared group/member/event query matrix (`collector_queries.py`), and a resumable historical backfill (`data/collector-cursor.json`). yt-dlp scraping stays only as a local fallback because hosted runners hit `Sign in to confirm you're not a bot`.
- Quota model: `search.list` costs 100 units, everything else 1 per 50 items. Each job passes an explicit `--budget`, and the 5-minute cron radar is gated by `RADAR_MIN_INTERVAL_MINUTES` (default 60) so a schedule can never drain the 10,000 unit daily quota.
- YouTube answers the RSS feeds with `503` for runner addresses (18 to 21 of 23 channels since 2026-12-25), so the near-real-time path is now the uploads playlist of the two group channels (`api_collect.py --uploads --handles`, 1 unit per channel) run on every second 5-minute tick: about 10 minutes per upload for 576 units/day, funded from the backfill line. Do not widen this to all 23 channels — that is 3,024 units/day and breaks the free quota.
- The RSS path reports three states (`rss_status`): `ok`, `partial`, `down`. `partial` keeps the run alive and hands the unmeasured channels to `scripts/rss_fallback.py`, which reads their uploads playlists through the API (1 unit per channel, at most once an hour, `rss_fallback` line in `quota_plan.py`). `down` means the feeds returned nothing at all. A tick fails only when a channel is covered by neither path; `data/rss-failures.json` records the split and is gitignored.
- Six consecutive feed failures trip a breaker (`BREAKER_AFTER` in `watch_youtube.py`) that defers the remaining channels instead of walking all 23 feeds three times each; a throttled runner therefore costs 6 requests, not 69.
- RSS stays the near-real-time ingest path for broadcasters; WebSub (`app/api/youtube-hub` + `websub.py`) only triggers `repository_dispatch: youtube-push` so the RSS poll runs immediately. It needs `WEBSUB_CALLBACK_URL`, `YOUTUBE_HUB_SECRET`, `GITHUB_DISPATCH_TOKEN`.
- Every record needs `date`, `published_at` and a positive `duration`: a video that is still streaming reports `PT0S` and must be left for a later sweep (`api_records.build_api_record` returns `None`), because one row without a length fails the Vercel build and the site keeps serving older data.
- New records must carry `duration_state: verified` plus `duration_source` (`youtube-data-api` or `yt-dlp-player`); `tests/duration-coverage.test.mjs` fails otherwise. The push step retries with `git pull --rebase` because other workflows (charts, MV views) commit to the same branch and caused `! [rejected]` failures.
- Playlist keywords: `sync_playlists.py` → `data/youtube-playlists.json` → `app/youtube-playlists.ts` → `app/playlists.ts`. Membership is API-only, uploads/likes lists are excluded, shorts never carry playlist keywords.
- Shorts → original video: `shorts_original.py` writes `data/shorts-originals.json` (`{short_id: {video_id, title, source, verified_at}}`), read by `app/shorts-originals.ts` and rendered as one truncated `▶ <title>` row under the tags of the shorts info panel. A link is only written when it is provable: an explicit `watch?v=`/`youtu.be/` link in the Short's own description, or the same normalised title on the same channel with a full-length original (≥60s). Never relax this to fuzzy matching, and never render the row when the key is absent. `tests/shorts-originals.test.mjs` re-checks every stored link against `contents.json`.
- AI summaries live in `data/summaries.json` and are joined in `app/catalog.ts`; the UI block hides itself when an entry is missing.
- Display-only description cleanup and hashtag extraction live in `app/description.ts`. Never rewrite `contents.json` descriptions for display.
- Dates: `date_contract.py` is the only rule. `date` is the Asia/Seoul calendar day, `published_at` keeps the exact instant (offset included). `api_collect`, `collect_external`, `watch_youtube` and `scripts/unify_dates.py` all call it, so an upload between 00:00 and 08:59 KST no longer lands on the previous day.
- Hashtags: `description_hashtags.py` mirrors `originalHashtags` in `app/description.ts`, and the result is stored as `description_hashtags` on every archive row and catalog item. `tests/fixtures/description-hashtags.json` is run by both `test_description_hashtags.py` and `tests/description-hashtags-contract.test.mjs`; changing one implementation without the other fails CI.
- Quota caps live in `quota_plan.py` only (9,266 of 10,000 units/day). Every workflow runs `python quota_plan.py --check` before it spends anything, so change the caps there, not in the YAML.
- A blocked or undated watch page is never a reason to drop a video: it goes to `data/pending-verification.json` and `pending_verification.py --drain` settles it through `videos.list` (1 unit per 50 ids). The 5-minute job drains at most once an hour with `--min-interval 60 --budget 2`. A row that used its six attempts is settled as `unverifiable` and is never queried again, so a permanent queue costs nothing.
- Music-show and broadcaster channels (`BROADCAST_CHANNELS` in `watch_youtube.py`) carry several artists, so `build_record` detects the group per video and drops off-topic uploads before any watch-page fetch. The batch stops after three blocked fetches to stay inside the job's 150-second budget.
- WebSub: `https://ikahive.kr` answers 308 to `https://www.ikahive.kr`, and a hub does not follow redirects, so `WEBSUB_CALLBACK_URL` must be the `www` host. `websub.py --verify-callback` fails on a redirect and prints the host to use. `websub-renew.yml` renews leases inside a 36-hour horizon and fails loudly when a secret is missing (the silent version left `repository_dispatch` at zero).

## 콘텐츠 등록 원칙 (영구)

키워드 일치는 **수집 후보를 발견하는 조건일 뿐**, 콘텐츠 등록을 승인하는 근거가 아니다.
모든 콘텐츠는 IVE 또는 KiiiKiii 및 소속 멤버와의 실질적인 관련성이 확인된 경우에만 등록한다.
이 원칙은 앞으로의 모든 수집·데이터 수정·기능 개발·배포에 우선한다.

1. **발견과 승인은 다르다.** `collector_queries.py`의 검색어, 채널명, 카테고리는 후보를
   모으는 데만 쓴다. 등록 여부는 `identity.verify`가 `VERIFIED`로 답할 때만 정해진다.
2. **기획사명·동명이인·동음이의어·일반 키워드는 근거가 아니다.** `STARSHIP`/`스타쉽`은
   소속 전체를 업로드하고, `키키`는 일상어이며, `IVE`는 영어 문장 속에서도 나온다.
   채널 근거는 아티스트 공식 채널과 멤버 개인 채널뿐이다(`CHANNEL_GROUP_TOKENS`,
   `CHANNEL_MEMBER_TOKENS`). 이 규칙이 2026-12-26 몬스타엑스·기현·엔하이픈 라이브를
   걸러낸 이유이며 `tests/test_channel_evidence.py`가 고정한다.
3. **공식 채널은 고유 채널 ID를 우선한다.** 베리즈는 이미 `OPERATOR_CHANNEL_ID`
   (`UCrc2h8rVQ8reval5l8bYzcw`)로 판정한다(`berriz_source.py`, `app/berriz-source.ts`).
   나머지 공식 채널도 같은 방식으로 넓히는 것이 목표이며, 이름은 ID가 없는 옛 행의
   대체 수단으로만 쓴다.
4. **보존 대상**: 데뷔 이전 활동(IZ\*ONE 등), 타 아티스트와의 협업 무대, 팬 콘텐츠,
   방송사 직캠. 제목이 다른 아티스트를 함께 부르더라도 우리 그룹·멤버 근거가 본문에
   있으면 남긴다.
5. **베리즈 정책 유지**: 운영 채널 이외의 베리즈 다시 보기·편집·클립은 모든 목록에서
   제외한다(`isBlockedBerrizRow`(웹), `berriz_source.blocked_berriz_record`(수집·감사)).
6. **오류는 규칙에서 고친다.** 개별 영상 삭제로 끝내지 않고 원인 규칙을 보완하고
   회귀 테스트를 같은 커밋에 추가한다(`identity.py` + `tests/test_*.py`,
   `tests/*.test.mjs`).
7. **네 플랫폼 동일 기준**: PC 웹·모바일 웹은 서버 렌더링 데이터 한 벌을 공유하고,
   정식·베타 Android는 같은 파이프라인이 만든 스냅샷을 내장한다. 플랫폼별로 판정
   기준을 따로 두지 않는다.
8. **자동 수집·자동 공개는 유지한다.** 승인 게이트를 통과한 행은 사람 손을 거치지 않고
   공개된다. 게이트를 우회하는 예외 경로를 만들지 않는다.
9. **정상 데이터의 대량 삭제와 불필요한 개편 금지.** 제외는 근거가 확인된 행 단위로
   하고, `data/identity-excluded.json`에 이유와 함께 남겨 재수집을 막는다.

## 공식 업데이트 노트 규칙 (누적 관리)

업데이트 노트의 유일한 원본은 `data/release-notes.json`이다. PC 웹·모바일 웹·
Android 앱은 이 파일 하나를 읽고, 플랫폼별로 다른 노트 파일을 새로 만들지 않는다.

- **표시 범위**: 각 항목의 `platform` 값이 `common`이면 모든 플랫폼, `pc`·`mobile`·
  `android`이면 해당 플랫폼에만 보인다. 웹은 `sectionsForPlatform()`(app/release-notes.ts),
  앱은 `releaseSectionsForApp()`(index.html)이 같은 규칙을 구현한다.
- **형식**: `label`은 기능명(굵게), `text`는 사용자가 이해할 수 있는 한 문장. 분류는
  신규 기능 · 시청 환경 · 화면 및 사용성 · 콘텐츠 및 데이터 · 자동 수집 및 동기화 ·
  안정성 개선 · Android 앱 가운데 해당하는 것만 쓴다.
- **날짜**: KST 기준 `YYYY.MM.DD`, 최신 항목이 배열 맨 앞. 같은 날짜의 관련 변경은
  한 릴리스로 합치고, 새 날짜를 만들기 전에 기존 날짜를 먼저 확인한다.
- **공개 제외**: 중간 개발 과정, QA·LAB 빌드 번호, 커밋 해시·PR·Issue 번호, API 할당량,
  테스트 개수, 인증서·서명·권한 정보, 픽셀·여백 수정, 폐기·원복된 기능, 미배포 기능,
  일상적인 자동 수집 기록. 내부 기록은 커밋과 PR 설명에 그대로 남긴다.
- **배포 기준**: 실제 운영에 반영된 뒤에만 항목을 쓴다. 웹은 main 배포, 앱은 정식 배포
  (소유자 승인) 이후이며, Android 항목은 정식 버전이 공개되면 버전을 함께 적는다.
- **중복 금지**: 같은 기능을 여러 번 고쳤으면 하나의 항목으로 합쳐 최종 동작만 적는다.
- **플랫폼 판정**: 같은 변경이 여러 화면에 적용되면 `common`이다(예: 좋아요·공유·자체
  YouTube 보기 제거, 재생 오류 복구). 동작 자체가 다르면 플랫폼 항목으로 나눠 적는다
  (예: 쇼츠 원본은 웹에서 YouTube로 열리고, 앱은 앱 안에서 재생한다).
- **출시 예정**: 아직 운영에 반영되지 않은 릴리스는 `pending: true`로 두고 화면에
  "출시 예정"으로 표시한다. 웹 main 배포와 앱 정식 배포가 끝나면 플래그를 지운다.
- **근거 없는 구간**: 저장소 첫 커밋 이전(Beta 0.1~0.9.8)은 확인 가능한 이력이 없으므로
  노트에 쓰지 않는다. 앱의 중간 QA 빌드는 개별 릴리스가 아니라 사용자 체감 기능 단위로
  묶어 날짜에 귀속한다.
- **검증**: `tests/release-notes.test.mjs`가 형식·분류·플랫폼 범위·금지 항목을, 앱 쪽
  `tests/release-notes.test.cjs`가 같은 원본의 렌더링을 검사한다. 규칙을 바꾸려면 두
  테스트를 함께 고친다.

## 2026.12.29 출시 동결 (0.9.29 QA 기준)

- 동결 대상: Chart & Awards 메뉴와 웹 데이터 연동, 좋아요·공유·자체 YouTube 보기 제거,
  베리즈 설명란, 해시태그 4개·본문 4줄, PC 자체 댓글 제거, 쇼츠 원본 연결, 기존 사용자
  데이터 보존, 공용 업데이트 노트. 다시 개발하지 않는다.
- Chart & Awards의 두 줄 라벨(`Chart &` / `Awards`)은 모바일 폭에 맞춘 기존 형태다.
- Android에는 자체 댓글 영역이 없다. 새로 만들지 않는다.
- 이번 출시에서 허용되는 변경은 업데이트 노트 정비, 재생 오류 복구 범위 정정, 문서 정정,
  버전·스냅샷 갱신뿐이다. 새 디자인·신규 기능·플레이어 재설계·별도 저장소나 DB는 금지한다.


- Identity is one gate: `identity.py` decides whether an upload belongs to IVE or KiiiKiii, and every ingest path (`collect_external.passes_filter`/`detect_group`, `api_records`, `watch_youtube` RSS + radar, `pending_verification`) goes through it. Evidence is a group spelling with real word boundaries (`(?<![A-Za-z])IVE(?![A-Za-z])`, so LIVE/GIVE/DRIVE/FIVE are not IVE), an official group/member channel, or a full unmistakable name; a broadcaster channel and the stored `category` are never evidence. `test_identity_verification.py` pins the rules, including the 2026-12-25 SBS `무엇이든 해줄지니` batch (이서진 + 리사) that used to enter the archive as IVE/이서.
- Korean member names need the *right* boundary too, not just the left one: `member_detect.surface_allowed` accepts a name only when what follows it is a particle chain (`이서가`, `키야는`, `유진이는`) or a name-keeping suffix (`레이적`, `키야대군`), so 이서진/이서현/가을비/가을 날씨/레이저/리즈 시절 never match. Titles arrive in NFD as well, so matching normalises to NFC first.
- `identity.verify` answers `VERIFIED`, `PENDING` or `REJECTED`, and only `VERIFIED` is published. Held rows go to `data/identity-review.json`, refused rows to `data/identity-excluded.json` with reason and a full record snapshot; `unified.build_catalog` drops ids listed as excluded. Restore a row a person confirmed with `python3 audit_identity.py --restore <id> --note "<who>"`, which stamps `identity_verified_by` on the row — that is the only way past the gate, and it is per id.
- `python3 audit_identity.py` re-checks the whole archive (report), `--apply` writes the exclusions/holds, corrects roster tags that no evidence supports and rebuilds the catalog, `--show <id>` prints one decision. Run it after any change to the identification rule; `test_identity_verification.AuditDataTest` fails when an excluded or held id is published again.
- Classification follows the source: a broadcaster upload is never `Original contents` (it is `Variety`, or Stage/Cover/Concert when those match) and never carries an agency series name as its category — `classify_contents.program_label` fills the programme name instead. `VARIETY_GENERIC` tolerates the `예　능` spelling broadcasters use (U+3000).
