<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Content and duration rules (mandatory)

Before touching `videos.json`, `youtube_lives.json`, `contents.json` or any
collector, read `CONTENT-POLICY.md`. In short: durations come only from
`videos.list` (integer seconds, hidden when unknown), merged Berriz sessions are
listed in `data/berriz-sessions.json` and owner decisions win, one dataset feeds
all four platforms, and publishing is atomic and validated. Run
`python3 -m unittest test_youtube_duration test_berriz_policy`,
`node --test tests/duration-format.test.mjs` and `python3 audit_content.py`
before proposing a data change.

Duration runs report `deferred` for ids that the batch budget never reached and
`errors` only for a failed lookup; both keep the stored value, and only `errors`
means something is broken upstream. The daily `update-videos` job uses
`--max-requests 200` so one run covers the whole archive (123 batches on
2026-12-24). `test_berriz_policy` imports `collect_external`, so the validation
job installs `yt-dlp` before running the Python suites.

## Descriptions and hashtags

`youtube_description.py` is the only writer of `description`. It reads
`snippet.description` (batched `videos.list`), stores the text verbatim, records
`description_state` (`verified` / `empty`), `description_source`,
`description_verified_at`, `description_hash` and `description_hashtags`.
A record is fetched once when it has no verified state; `empty` and `unavailable`
are answers and are not re-asked, so a run only pays for new or legacy rows.
Failures keep the last text and stay unverified. Hashtags in UI are read-only and
never feed the classifier; `audit_content.py` reports `description_states` and
`missing_description` next to the duration coverage.
