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
- Archive data is refreshed by `.github/workflows/update-videos.yml` (yt-dlp + YouTube Data API). The push step retries with `git pull --rebase` because other workflows (charts, MV views) commit to the same branch and caused `! [rejected]` failures.
- Playlist keywords: `sync_playlists.py` → `data/youtube-playlists.json` → `app/youtube-playlists.ts` → `app/playlists.ts`. Membership is API-only, uploads/likes lists are excluded, shorts never carry playlist keywords.
- AI summaries live in `data/summaries.json` and are joined in `app/catalog.ts`; the UI block hides itself when an entry is missing.
- Display-only description cleanup and hashtag extraction live in `app/description.ts`. Never rewrite `contents.json` descriptions for display.
