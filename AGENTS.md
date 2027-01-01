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
- Quota model: `search.list` costs 100 units, everything else 1 per 50 items. Each job passes an explicit `--budget`, and the 5-minute cron radar is gated by `RADAR_MIN_INTERVAL_MINUTES` (default 120) so a schedule can never drain the 10,000 unit daily quota.
- YouTube answers the RSS feeds with `503` for runner addresses (18 to 21 of 23 channels since 2026-12-25), so the near-real-time path is the uploads playlist of the two group channels (`api_collect.py --uploads --handles`, 1 unit per channel) run on every second 5-minute tick: about 10 minutes per upload for 576 units/day, funded from the backfill line. The same playlist read is repeated for **all 48 official and reviewed external channels** once an hour by `recent-recheck.yml` (1 unit per channel, 50-unit cap, `recent24h` line). Do not move that full sweep onto the 5-minute tick — 48 channels × 288 runs is 13,824 units/day and breaks the free quota.
- The RSS path reports three states (`rss_status`): `ok`, `partial`, `down`. `partial` keeps the run alive and hands the unmeasured channels to `scripts/rss_fallback.py`, which reads their uploads playlists through the API (1 unit per channel, at most once an hour, `rss_fallback` line in `quota_plan.py`). `down` means the feeds returned nothing at all. A tick fails only when a channel is covered by neither path; `data/rss-failures.json` records the split and is gitignored.
- Six consecutive feed failures trip a breaker (`BREAKER_AFTER` in `watch_youtube.py`) that defers the remaining channels instead of walking all 23 feeds three times each; a throttled runner therefore costs 6 requests, not 69.
- RSS stays the near-real-time ingest path for broadcasters; WebSub (`app/api/youtube-hub` + `websub.py`) only triggers `repository_dispatch: youtube-push` so the RSS poll runs immediately. It needs `WEBSUB_CALLBACK_URL`, `YOUTUBE_HUB_SECRET`, `GITHUB_DISPATCH_TOKEN`. Leases cover the RSS registry plus every `EXTERNAL_CATALOG` and `FAN_CHANNELS` entry (`websub.all_channel_pairs`), so an approved fan crew no longer waits for its rotation turn; pushed IDs still pass `api_collect.Collector.publish` and the fan-lane/quarantine gate.
- Every record needs `date`, `published_at` and a positive `duration`: a video that is still streaming reports `PT0S` and must be left for a later sweep (`api_records.build_api_record` returns `None`), because one row without a length fails the Vercel build and the site keeps serving older data.
- New records must carry `duration_state: verified` plus `duration_source` (`youtube-data-api` or `yt-dlp-player`); `tests/duration-coverage.test.mjs` fails otherwise. The push step retries with `git pull --rebase` because other workflows (charts, MV views) commit to the same branch and caused `! [rejected]` failures.
- Playlist keywords: `sync_playlists.py` → `data/youtube-playlists.json` → `app/youtube-playlists.ts` → `app/playlists.ts`. Membership is API-only, uploads/likes lists are excluded, shorts never carry playlist keywords.
- Shorts → original video: `shorts_original.py` writes `data/shorts-originals.json` (`{short_id: {video_id, title, source, verified_at}}`), read by `app/shorts-originals.ts` and rendered as one truncated `▶ <title>` row under the tags of the shorts info panel. A link is only written when it is provable: an explicit `watch?v=`/`youtu.be/` link in the Short's own description, or the same normalised title on the same channel with a full-length original (≥60s). Never relax this to fuzzy matching, and never render the row when the key is absent. `tests/shorts-originals.test.mjs` re-checks every stored link against `contents.json`.
- AI summaries live in `data/summaries.json` and are joined in `app/catalog.ts`; the UI block hides itself when an entry is missing.
- Display-only description cleanup and hashtag extraction live in `app/description.ts`. Never rewrite `contents.json` descriptions for display.
- Dates: `date_contract.py` is the only rule. `date` is the Asia/Seoul calendar day, `published_at` keeps the exact instant (offset included). `api_collect`, `collect_external`, `watch_youtube` and `scripts/unify_dates.py` all call it, so an upload between 00:00 and 08:59 KST no longer lands on the previous day.
- Hashtags: `description_hashtags.py` mirrors `originalHashtags` in `app/description.ts`, and the result is stored as `description_hashtags` on every archive row and catalog item. `tests/fixtures/description-hashtags.json` is run by both `test_description_hashtags.py` and `tests/description-hashtags-contract.test.mjs`; changing one implementation without the other fails CI.
- Quota caps live in `quota_plan.py` only (8,030 of 10,000 units/day, 1,970 margin). Every workflow runs `python quota_plan.py --check` before it spends anything, so change the caps there, not in the YAML.
- Cadence: `auto-sync.yml` every 5 minutes (WebSub + fast uploads + fan lane + pending), `recent-recheck.yml` hourly (page one of all 48 channels), `update-videos.yml` daily (uploads/search/backfill/playlists), `audit-rotation.yml` daily (one sixth of the roster four pages deep, `scripts/audit_rotation_slice.py`, so the last 30 days are re-audited within a week), and `audit-recovery.yml` (candidate backlog). `recent-recheck` and `audit-rotation` share the `update-videos` concurrency group so no two writers touch the archive at once.
- A blocked or undated watch page is never a reason to drop a video: it goes to `data/pending-verification.json` and `pending_verification.py --drain` settles it through `videos.list` (1 unit per 50 ids). The 5-minute job drains at most once an hour with `--min-interval 60 --budget 2`. A row that used its six attempts is settled as `unverifiable` and is never queried again, so a permanent queue costs nothing.
- Music-show and broadcaster channels (`BROADCAST_CHANNELS` in `watch_youtube.py`) carry several artists, so `build_record` detects the group per video and drops off-topic uploads before any watch-page fetch. The batch stops after three blocked fetches to stay inside the job's 150-second budget.
- Live banner: `/api/on-air` reads `data/on-air.json`, never the Data API. The route used to call `playlistItems`/`videos` once a minute per visitor — three units per cache window, up to 4,320 a day, none of it in `quota_plan.py` — so it competed with the ingest for the same key and answered `503` once the quota was gone. `api_collect.write_on_air` now records what YouTube said while the uploads sweep already had the items, `refresh_on_air` spends the sweep's single `videos.list` on the newest upload of each group channel, and a state expires after `ON_AIR_TTL_SECONDS` (45 min) so a stream that ended while nobody collected cannot stay "live". The route drops the file after 20 minutes (`checked` is epoch ms) and the channel map is pinned against `ON_AIR_CHANNEL_IDS` by `test_on_air_state.py`. `IKAHIVE_ON_AIR_SOURCE` points a local run at its own copy.
- Fan requeue settles two kinds of holds: `미등록 채널` whose channel is publishable now (a crew or an external publisher reviewed since the upload was met) and `fan-title-unproven` whose title the current evidence rule finally proves. A hold whose evidence still fails stays in `data/quarantine.json` instead of spending a unit. Every id YouTube answered for is released after the attempt, even when nothing was published, so a refused id is not re-read on every run.
- WebSub: `https://ikahive.kr` answers 308 to `https://www.ikahive.kr`, and a hub does not follow redirects, so `WEBSUB_CALLBACK_URL` must be the `www` host. `websub.py --verify-callback` fails on a redirect and prints the host to use. `websub-renew.yml` renews leases inside a 36-hour horizon and fails loudly when a secret is missing (the silent version left `repository_dispatch` at zero). The daily `--force` pass now renews about 150 leases (RSS registry + verified external + approved fan crews); quarantined channels are excluded.

## Menu structure (one line on both shells)

- `app/OneUiDock.tsx` owns the main menu: `contents`, `shorts`, `live`, `fan`, `awards` — five tabs, so the row fits one line on PC (`dockRows=1` at 1280) and the mobile bar (`grid-cols-5`).
- `live` is one menu for two platforms. The stored `SectionTab` values stay `youtube` / `berriz` (URLs, players, buckets, exclusion logic), and `dockTabFor()` / `selectDockTab()` map between them; the UI narrowing lives in `livePlatform` (`all` | `youtube` | `berriz`) driven by `LIVE_PLATFORMS` in `app/archive-taxonomy.ts`.
- Deep links: `?tab=live` opens the merged shelf, `?tab=youtube` / `?tab=berriz` (also `?live=youtube|berriz`) pick the platform, and the app writes `?tab=live` for All and `?tab=<platform>` otherwise. `page.tsx` reads the platform from `params.live`, never from `params.tab` (`tests/live-content.test.mjs` pins this).
- Every merged row keeps its origin: `video.live_platform` (fallback `liveSourceOf`) drives the card label, and a platform chip only offers the category chips that platform actually has. Bucket chips with zero rows are hidden, not disabled — including the Shorts row, which has no category chips at all (`console-category-row.is-search-only` collapses it).

## Berriz uploads and the 60-second path

- The operator channel (`@Omniscient_Viewpoint`, `UCrc2h8rVQ8reval5l8bYzcw`) is part of the every-second fast upload sweep in `minute-sync.sh`, and the Data API fallback writes its episodes to `videos.json` through `api_records.build_berriz_record`, never to `contents.json`. The record keeps the original description and hashtags and records `description_source: youtube-data-api`; a missing `snippet.description` is an incomplete lookup, not an empty description.
- The WebSub lane commits `contents.json`, `videos.json`, and `youtube_lives.json`; a Berriz event reaches the API collector, then `videos.json`, then the independent feed/publication path without a website build.
- `scripts/audit_berriz_uploads.py --check` pages the complete uploads playlist and compares it with the operator rows in `videos.json`; `--repair` sends gaps through the normal API collector. The current archive has 161/161 operator uploads.
- Archive additions, catalog rebuilds, and cursor/channel writes use a temporary file plus `os.replace`; publication retries are bounded at three attempts and keep the last good data when all lose.
- `websub-renew.yml` resubscribes every channel daily (`--force`) because a lease can look healthy while the hub has silently stopped pushing.

## 앱 데이터 동기화 계약 (`/app-snapshot.json`)

Android 앱(정식·베타)은 APK를 다시 만들지 않고 콘텐츠를 갱신한다. 그 통로가 이 저장소가 배포하는 단일 파일이다.

- `scripts/build_app_snapshot.mjs`가 `public/app-snapshot.json`을 만든다. `npm run build`가 `npm run check` 다음에 실행하므로, 데이터 커밋 → 배포마다 새 파일이 올라간다.
- 파일 구조: `{ schema: 1, version, excluded, files: { youtube_lives, videos, contents, charts, awards, mv, shorts_originals } }`. `version`은 파일 내용과 제외 목록의 sha256 앞 40자다.
- `files`는 웹이 이미 검증해 발행한 원본 그대로다. 단, 외부 Bubble LIVE 재업로드는 원본 데이터 정리가 끝나기 전에도 발행 시점에 제외한다. 확인된 ID `oDgSSqnkiFY`, `Y1Nbpj_eWV8`은 원본에서 정리된 이후에도 `excluded`에 유지한다. 앱은 이걸 받아 자기 `prepare()`로 한 번 더 거른다(베리즈 운영 채널 규칙, 그룹·멤버 확인).
- `excluded`는 `data/identity-excluded.json`의 id 목록이다. 앱은 원본에서 사라진 행을 보관하는데, 감사에서 거부된 행까지 보관하지 않도록 이 목록을 함께 내려보낸다.
- 생성기가 막는 것: 잘못된 video id, 중복 id, IVE·KiiiKiii가 아닌 그룹, 재생시간 0, 빈 차트·시상식·MV, 아카이브에 없는 쇼츠 링크. 걸리면 빌드가 실패하므로 앱에 검증 안 된 행이 내려가지 않는다. 발행일이 없는 행은 경고만 남기고 통과시킨다(웹도 날짜 없이 노출한다).
- 생성기는 `public/app-version.json`(175바이트)도 함께 쓴다. 앱은 실행할 때 이 파일만 확인하고, 적힌 버전이 자기 캐시와 같으면 6MB 아카이브를 받지 않는다.
- 아카이브는 `/app-snapshot.json?v=<version>`으로 받는다. 버전이 붙은 주소라 이전 캐시가 대신 응답할 수 없고, 본문의 `version`이 방금 확인한 값과 다르면 배포가 어긋난 것으로 보고 버린다.
- 두 요청 모두 사용자 지정 헤더가 없어 단순 요청이다. WebView는 `appassets` 출처에서 `www.ikahive.kr`로 요청하므로, `If-None-Match` 같은 헤더를 붙이면 정적 파일이 답할 수 없는 preflight가 발생한다.
- 실패하면 마지막 정상 캐시를 유지하고, 필요하면 GitHub 원본 경로로 되돌아간다.
- 이 파일을 손으로 고치지 않는다. 데이터는 원본 JSON에서만 바뀐다.

## 업로더 신원이 분류의 유일한 근거

행의 `category`는 "어떤 시리즈인가"이고, 그 시리즈가 공식인지는 **업로더 채널 id**가 정한다. 채널 이름이나 행에 적힌 이름으로 추정하지 않는다.

- `data/uploader-map.json`: `video_id → {channel_id, channel}`. `scripts/verify_uploaders.py`가 YouTube `videos.list`의 `snippet.channelId`로 채운다.
- `channel_registry.py`: `OFFICIAL_CHANNELS`(11), `EXTERNAL_CHANNELS`(206), `FAN_CHANNELS`(101), `QUARANTINED_CHANNELS`(17). 목록에 없는 채널은 격리 대상이다.
- `scripts/classify_uploaders.py`: 업로더 맵과 registry로 `category`·`channel`·`source_kind`를 다시 쓰고, 격리 행은 `data/quarantine.json`으로 옮긴다. `--apply` 없이 실행하면 계획만 출력한다.
- `api_records.build_api_record`와 `collect_external.py`는 registry에 없는 업로더를 발행하지 않는다. 채널 id를 모르면 `identity.note_pending`, 금지 채널이면 `quarantine.hold_video`.
- 외부(방송국·외부 채널) 행의 `category`는 그 채널의 실제 이름이다. `IVE STAGE`·`KK'stage` 같은 공식 시리즈 이름은 공식 업로더 행에만 남는다.
- 새 채널을 추가할 때는 `data/uploader-audit.json`의 실제 채널 제목을 확인하고, 팬 채널·사칭·다른 아티스트는 `QUARANTINED_CHANNELS`에 둔다. 격리된 행은 채널을 등록하면 `classify_uploaders.py --apply`로 되살아난다.
- 지켜야 할 계약: `test_channel_registry.py` (공개 행의 업로더, 격리 누출, 수집기 게이트).

## 외부 발행처 카탈로그 (`data/external-channels.json`)

방송국·공식 채널 밖의 출처(광고주, 화보·매거진, 해외 매체, 음원 플랫폼, 행사 주최)는
`data/external-channels.json`에 사람이 검토한 행으로만 들어온다. registry의
`EXTERNAL_CHANNELS`는 "발행 가능한가"를, 이 파일은 "어떤 종류의 발행처인가"(`role`)를
답한다. 파일에 없는 채널은 지금처럼 격리 대상이다.

- `role` 값은 `brand`·`magazine`·`music-platform`·`global-media`·`studio`·`event`·`press`
  일곱 개다. `channel_registry.role_of(id)`로 읽고, 행의 `source_kind`는 여전히
  `external`이다(역할은 분류가 아니라 설명이다).
- 발견은 `scripts/survey_external_channels.py`가 한다. `data/external-survey-queries.json`의
  질의군(광고·화보·음원 플랫폼·해외 매체·스튜디오·다국어·행사)으로 검색해 **채널 id**를
  모으고, registry가 모르는 채널만 `unregistered`로 보고한다. 검색 결과는 제안일 뿐이며
  수집하지 않는다.
- 검증은 `scripts/verify_external_channels.py`가 한다. 핸들 → `externalId` → 핸들이 같은
  채널을 가리키는지, 그 채널이 IVE·KiiiKiii를 제목에 쓴 업로드를 실제로 가졌는지를 확인하고
  `verified_at`·`evidence`를 채운다. 핸들이 바뀐 경우 id를 기준으로 핸들만 고친다.
  `--probe @handle`로 후보 한 건을 검토한다.
- 깊은 과거분은 `scripts/backfill_external_channels.py`(운영자용, yt-dlp)가 채널 자체를
  훑어 `collect_external.build_record` 게이트를 그대로 통과시킨다. 날짜나 재생시간이 없는
  행은 발행하지 않는다.
- 자동 수집은 두 갈래다. `update-videos.yml`이 `api_collect.py --uploads --pool official`과
  `--pool external --per-channel 200`을 나눠 실행하고(공식 27채널 27단위 + 외부 21채널
  84단위, uploads 400단위 안), 다국어·매거진 질의는 `keyword_dictionary.py`의 `press`·
  `multilingual` 계열로 검색 매트릭스에 들어간다. 검색 실행당 질의 수는 그대로라
  (`EXTENDED_SHARE`) 하루 사용량은 늘지 않고 순환 주기만 길어진다.
- 한 편씩 올리는 발행처는 제목이 유일한 근거다. `channel_registry.TITLE_EVIDENCE_ROLES`
  (`global-media`·`press`·`event`·`studio`·`music-platform`)에 속한 채널은 설명란의
  출연진 목록으로 통과할 수 없고, `identity.subject_evidence(title, description, group)`를
  통과해야 한다. 스튜디오(1theK)는 가수당 MV 하나, 음원 플랫폼(멜론)은 수상자당 수상소감
  하나를 올리므로 같은 이유다.
- 전곡·전체 생중계처럼 제목이 행사명인 영상은 `identity.chapter_names_subject`가 구제한다.
  설명란의 타임스탬프 챕터(`1:12:11 IVE (아이브)`)는 구간 근거이고, 맨 위 출연진 문장은
  근거가 아니다. 이 구분이 없으면 MMA 다시보기 같은 정상 행이 함께 지워진다.
- 지금 카탈로그의 음원 플랫폼은 Spotify Korea·멜론 Melon, 스튜디오는 1theK·1theK
  Originals·STONE MUSIC이다(모두 `--probe`로 핸들·id·업로드 근거 확인).
- 사후 감사는 `scripts/audit_external_rows.py`(`--apply`면 행 삭제 + 카탈로그 재생성).
  `data/external-row-audit.json`의 `dropped`는 **누적**이고 각 행에 `dropped_at`이 붙으며,
  `off_topic_now`가 이번 실행 결과다. 깨끗한 재실행이 이전 삭제 기록을 지우지 않는다.
- 계약: `test_external_channels.py` (카탈로그 형식, 다른 종류와의 id 충돌 금지, 수집 로스터·
  검색망 포함, 검증기 동작, 질의군, 제목·챕터 근거 규칙).

## 팬 채널 레인 (`fan_lane.py`)

팬 채널은 격리가 아니라 네 번째 분류(`channel_registry.FAN`)다. 팬 재업로드·사칭·댄스
커버는 `QUARANTINED_CHANNELS`에 남고, 목록에 없는 채널의 기본값은 격리다.

- `fan_lane.inspect(title, live, description)`이 유일한 판정기다. `Fan Contents` 탭은
  직캠 전용이 아니므로 **모든 팬 콘텐츠**(직캠·팬 편집·팬 창작물·정보·분석·무대 모음·기타)를
  받고, `fan_lane.kind_of`가 기존 키워드 규칙(`classify_contents.STAGE_COMPILATION` 재사용)으로
  `fan_kind`를 정한다. 값은 `KINDS` 여섯 개이고 `app/archive-taxonomy.ts`의 `FAN_KINDS`와
  같아야 한다(`tests/fan-contents.test.mjs`).
- 근거는 **제목**이다. 그룹 표기는 `identity.group_evidence`의 단어 경계를 쓰고(LIVE/GIVE는
  IVE가 아니다), 회원 이름은 `member_detect`가 허용한 표면만 인정한다. 설명·해시태그만으로는
  `fan-title-unproven`이다. 해시태그는 발견용이지 근거가 아니다(여러 그룹을 태그하는 크루).
- 팬의 개인 라이브, 그 재업로드, 라이브에서 잘라낸 편집물은 **영구 차단**이다. 판정 이유
  `fan-live`·`fan-live-clip`이면 `fan_lane.block`이 `data/fan-live-block.json`에 id를 적고,
  `unified.excluded_ids`·`build_api_record`·앱 스냅샷 `excluded`가 그 id를 다시는 내보내지
  않는다. 대기열에 남겨 재시도하지 않는다.
- `api_records.build_api_record`와 `collect_external.build_record`는 격리 판정 **전에** 팬
  레인을 확인하고, 거절되면 `quarantine.hold_video`에 이유를 남긴다. `collect_external
  .passes_filter`의 `FAN_CREATIVE_TITLE`은 공식·방송사 행에만 적용되므로 팬 크루의 팬메이드
  창작물은 팬 레인에서 살아남는다.
- 수집은 `api_collect.py --fan-uploads`(업로드 재생목록 2채널 = 2단위 + 과거 페이지
  1단위, `quota_plan`의 `fan_uploads` 8회/일 3단위)이고 `minute-sync.sh`가 호출한다. 한
  채널에서 5개든 25개든 1단위이므로 25개를 읽는다(`--per-channel 25`) — 순회가 6일이어도
  그 사이 올라온 영상을 잃지 않는다. 순서는 `pick_fan_channels`의 waterline이다: 오래
  읽지 않은 크루가 먼저(`cursor.fan_checked`), 최근에 읽은 그룹이 뒤로 밀린다
  (`fan_recent_groups`, `data/fan-channel-groups.json`의 그룹 표). 과거 페이지도
  `fan_history_at` waterline으로 돌고 토큰은 `fan_history`에 채널별로 남는다. 수동 전체
  수집은 `--fan-backfill --fan-pages N`.
- 채널 발견은 `scripts/discover_fan_channels.py`(격리 파일만 읽음, API 0단위) → 검증은
  `scripts/verify_fan_channels.py`가 한다. 판정은 approved / conditional / review /
  rejected 넷이고, 근거는 보관 업로드 표본의 제목 적중률(`hits`·`share`)과 공개 채널
  페이지(`--fetch`: 제목·채널 ID, 쿼터 0)다. 이미 `QUARANTINED_CHANNELS`에 적힌 채널과
  공식·기관 사칭 이름은 rejected로 남는다. `--apply`가 approved·conditional만
  `channel_registry.FAN_CHANNELS`(생성 블록)에 등록하고 그룹 표를 쓴다. 검토 결과는
  `data/fan-channel-review.json`에 남는다.
- 순회가 밀린 사이 격리에 쌓인 업로드는 `api_collect.py --fan-requeue`가 한 번에 정산한다
  (50개당 1단위, `data/quarantine.json`에서 정산된 행은 `quarantine.release`로 제거). 일정
  작업이 아니라 `.github/workflows/fan-requeue.yml`의 수동 실행이고, 하루 계획의 700단위
  여유 안에서만 쓴다. 현재 수용력은 `scripts/fan_collection_status.py`가 계산한다(101채널:
  최신 순회 6.3일, 과거 50개 페이지 12.6일).
- 팬 행은 `shorts`를 갖지 않는다. `shorts_tabs.apply_shorts_flag`가 먼저
  `source_kind == "fan"`을 확인해 형식 탐색 없이 false로 두고 시청 주소를 쓴다. 팬 영상은
  Fan Contents 선반에만 남고 Shorts 탭은 그룹 자체 세로 영상만 담는다. 이 규칙이 없으면
  Shorts 엔드포인트로 제공되는 직캠이 쇼츠 탭에 섞여 `tests/fan-contents.test.mjs`가 빌드를
  멈춘다(2026-12-29 349행 사고). `test_fan_lane.FanShortsShelfTest`가 함께 검사한다.
- 정산 재시도는 리베이스가 아니라 최신 tip에서 수집기를 다시 돌린다. 5분 동기화가 같은 JSON에
  커밋하므로 `contents.json`·`catalog.json` 병합은 매번 충돌하고, 정산할 id는 정산 전까지
  `data/quarantine.json`에 남아 있어 재실행이 데이터를 잃지 않는다(`fan-requeue.yml`).
- 발행 행은 `source_kind: fan` + `fan_kind`이고 `category`는 채널 이름이다. 웹은 `Fan
  Contents` 탭(`SectionTab = "fan"`)에서만 보여 주고 `Contents` 선반에는 섞지 않는다. 탭의
  분류 칩은 `FAN_KINDS`(PC `gallery.tsx`, 모바일 `MobileView.tsx` 공통)이고, 앱은 스냅샷의
  같은 필드를 읽는다.
- `unified.video_item`이 `channel_id`·`source_kind`·`fan_kind`를 `catalog.json`까지 넘기고
  `app/catalog.ts`가 그대로 옮긴다. 이 값이 빠지면 선반 구분이 비므로, 카탈로그 필드를 줄일
  때는 `tests/personal-playlists.test.mjs`·`tests/fan-contents.test.mjs`와 함께 본다.
- 계약: `test_fan_lane.py`(판정·종류·차단), `tests/fan-contents.test.mjs`(분류 일관성,
  차단 id), `test_channel_registry.py`(업로더 신원), `tests/personal-playlists.test.mjs`(상단 6개 탭).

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
