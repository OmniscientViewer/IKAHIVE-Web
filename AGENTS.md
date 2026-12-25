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
- RSS stays the near-real-time ingest path; WebSub (`app/api/youtube-hub` + `websub.py`) only triggers `repository_dispatch: youtube-push` so the RSS poll runs immediately. It needs `WEBSUB_CALLBACK_URL`, `YOUTUBE_HUB_SECRET`, `GITHUB_DISPATCH_TOKEN`.
- New records must carry `duration_state: verified` plus `duration_source` (`youtube-data-api` or `yt-dlp-player`); `tests/duration-coverage.test.mjs` fails otherwise. The push step retries with `git pull --rebase` because other workflows (charts, MV views) commit to the same branch and caused `! [rejected]` failures.
- Playlist keywords: `sync_playlists.py` → `data/youtube-playlists.json` → `app/youtube-playlists.ts` → `app/playlists.ts`. Membership is API-only, uploads/likes lists are excluded, shorts never carry playlist keywords.
- AI summaries live in `data/summaries.json` and are joined in `app/catalog.ts`; the UI block hides itself when an entry is missing.
- Display-only description cleanup and hashtag extraction live in `app/description.ts`. Never rewrite `contents.json` descriptions for display.
- Dates: `date_contract.py` is the only rule. `date` is the Asia/Seoul calendar day, `published_at` keeps the exact instant (offset included). `api_collect`, `collect_external`, `watch_youtube` and `scripts/unify_dates.py` all call it, so an upload between 00:00 and 08:59 KST no longer lands on the previous day.
- Hashtags: `description_hashtags.py` mirrors `originalHashtags` in `app/description.ts`, and the result is stored as `description_hashtags` on every archive row and catalog item. `tests/fixtures/description-hashtags.json` is run by both `test_description_hashtags.py` and `tests/description-hashtags-contract.test.mjs`; changing one implementation without the other fails CI.
- Quota caps live in `quota_plan.py` only (9,098 of 10,000 units/day). Every workflow runs `python quota_plan.py --check` before it spends anything, so change the caps there, not in the YAML.
- A blocked or undated watch page is never a reason to drop a video: it goes to `data/pending-verification.json` and `pending_verification.py --drain` settles it through `videos.list` (1 unit per 50 ids). The 5-minute job drains at most once an hour with `--min-interval 60 --budget 2`.
- Music-show and broadcaster channels (`BROADCAST_CHANNELS` in `watch_youtube.py`) carry several artists, so `build_record` detects the group per video and drops off-topic uploads before any watch-page fetch. The batch stops after three blocked fetches to stay inside the job's 150-second budget.
- WebSub: `https://ikahive.kr` answers 308 to `https://www.ikahive.kr`, and a hub does not follow redirects, so `WEBSUB_CALLBACK_URL` must be the `www` host. `websub.py --verify-callback` fails on a redirect and prints the host to use. `websub-renew.yml` renews leases inside a 36-hour horizon and fails loudly when a secret is missing (the silent version left `repository_dispatch` at zero).
