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
