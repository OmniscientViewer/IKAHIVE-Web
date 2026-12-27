# IKAHIVE Moments 0.1.2 Preview — Handoff

Branch: `feature/moments-preview` (based on `main`). Nothing here is merged or deployed to
production. The video archive, app snapshot, collectors, quota plan and Android app are out
of scope and were not modified.

## Status (final for this preview)

| Step | State |
| --- | --- |
| Existing repo inspection | done |
| Branch `feature/moments-preview` | done |
| Data contract + preview seed (27 posts / 79 stills) | done |
| Catalog (dedupe, members, sources, permissions, search) | done |
| UI (`/moments`, group pages, viewer, theme, i18n) | done |
| Collector engine + verification | done |
| Auto refresh workflow + snapshot/version | done |
| Node/Python/HTTP/E2E tests | done — see evidence below |
| Production build | done (`npx next build`) |
| Running preview | done — http://localhost:12000 (public work URL on port 12000) |
| Full existing regression | 230/233; 3 failures pre-exist on `main` (Berriz live descriptions) |
| Vercel Preview deployment | attempted by the GitHub integration; failed on the same pre-existing `npm run build` gate (no Vercel CLI auth to inspect/retry) |
| Draft PR / approval | pending owner review; no merge, no production deploy |

## Preview URLs

- `/moments`
- `/moments/IVE`
- `/moments/KiiiKiii`
- `/moments-snapshot.json`, `/moments-version.json` (`f8454db491e2c36d6cb070880a1b2d218e7d72e4`)

The server is the production build (`npx next start -p 12000`), not the dev server.

## Evidence

```text
python3 -m unittest discover -s scripts/moments/tests -t . -v     37 passed
node --test tests/moments-data.test.mjs tests/moments-ui.test.mjs  25 passed
CHROME_NO_SANDBOX=1 node tests/moments-e2e.mjs                     16 browser checks passed
node tests/moments-smoke.mjs                                       7 HTTP checks passed
python3 -m scripts.moments.verify                                  OK 27/27 posts, 79 images
npx next build                                                     compiled + 14 static pages
npm test                                                           230 pass / 3 fail (all pre-existing)
```

Screenshots are in `.agent_tmp/moments-evidence/` on this workspace (gitignored):
`pc-01-hero`, `pc-02-ive-expanded`, `pc-03-viewer`, `pc-04-policy`, `mobile-01-hero`,
`mobile-02-filters`, `mobile-03-menu`, `mobile-04-viewer`.

### Known pre-existing failures

`tests/berriz-live-descriptions.test.mjs` fails with 3 assertions on `main` as well
(verified in a clean `git worktree` of `main`). The stored Berriz description for
`p8yXx2aNXMw` is no longer hashtag-only, so the existing video archive test suite is red
before this branch. Moments does not touch Berriz data, descriptions, catalog or tests.
Fixing that needs a separate decision about the live description data and is out of scope.

Consequences:

- `npm run build` (which runs `npm run check`) fails on that pre-existing test, so the
  Vercel `buildCommand` cannot succeed until `main` is green.
- This preview was built with `npx next build` and served locally to keep the evidence
  independent of that unrelated failure.
- Vercel did create a preview deployment from this branch, but it failed at the shared
  `npm run build` gate. The check link is
  https://vercel.com/om-7a60/ikahiveweb/GYf9nP27HB13eFDzq4uSPoDp7wFc (inspect requires
  project auth, which is not available here). It will stay red until `main` passes check.
  The working production build on port 12000 is the preview for this review.

## How to run

```bash
npm run dev -- -p 12000            # dev preview
npx next build && npx next start -p 12000   # production preview
npm run moments:check             # typecheck + 25 Node + 37 Python + verify + snapshot
CHROME_NO_SANDBOX=1 npm run moments:e2e
npm run moments:smoke
python3 -m scripts.moments.verify_accounts --allow-network
```

## Rules carried over from the brief

- No main merge, no production deploy, no Android change before owner approval.
- Original bytes are never re-encoded or downscaled; thumbnails are separate files with
  their own SHA-256.
- Only permission-verified sources are collected. Preview rows are synthetic placeholders
  and are refused by the live publishing path.
- Photo data stays under `data/moments/`, media under `public/moments-media/`, collector
  under `scripts/moments/`, snapshot under `public/moments-snapshot.json`. The video
  archive, `scripts/build_app_snapshot.mjs` and the YouTube quota are untouched.
- `app/moments/moments.css` is scoped to `.moments-root`; the only main-site edit is the
  `MOMENTS` link in `app/gallery.tsx`.

## Approval gate

Review the preview, then decide whether to (1) activate official-account grants, (2) run
live collection, (3) verify + rebuild the snapshot, (4) merge to `main`, (5) deploy
production. Each step is separate and none has been taken.
