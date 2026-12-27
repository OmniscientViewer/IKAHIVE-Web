# IKAHIVE Moments 0.1.2 Preview — Handoff

Branch: `feature/moments-preview` (based on `main`). Nothing in this work is merged or
deployed to production. Existing video archive, app snapshot, collectors, quota plan and
Android app are out of scope and must not be modified.

## Goal

A photo archive (`/moments`) that lives beside the existing video archive in the same
Next.js app, but keeps its own data, collectors, media cache and snapshot separate.

Required scope (all items must ship in the preview):

- 50/50 IVE · KiiiKiii landing hero; the selected group's pane expands
- Per-group pages `/moments/IVE`, `/moments/KiiiKiii`
- Member classification, SNS-style post grid, Instagram · X · Berriz source filters
- Per-post source icon and original-post link
- Multi-photo slideshow, photo zoom viewer, original quality preserved
- Post-level duplicate removal and image-level checksum checks
- Empty search box, light/dark theme, full menu/filter set
- PC and mobile responsive layout
- Permission-verified collection engine, source verification, auto refresh, snapshots

## Status

| Step | State |
| --- | --- |
| Existing repo inspection | done |
| Branch `feature/moments-preview` | done |
| Data contract + preview seed | in progress |
| Catalog (dedupe, members, sources, permissions, search) | pending |
| UI (`/moments`, group pages, viewer, theme, i18n) | pending |
| Collector engine + verification | pending |
| Auto refresh workflow + snapshot/version | pending |
| Node/Python/HTTP/E2E tests + regression | pending |
| Local preview, Draft PR, evidence | pending |

## Rules carried over from the brief

- No main merge, no production deploy, no Android change before owner approval.
- Original image bytes are never re-encoded or downscaled. Thumbnails, when needed, are
  separate derivative files with their own checksum.
- Only permission-verified sources are collected. Preview rows are synthetic placeholders
  and are refused by the live publishing path.
- Photo data lives under `data/moments/`, media under `public/moments-media/`, collector
  under `scripts/moments/`, snapshot under `public/moments-snapshot.json`. None of these
  paths are read by the existing video archive or by `scripts/build_app_snapshot.mjs`.

## Continue here

Run `npm run moments:check` for the Moments test suite and `npm run check` for the existing
regression suite. Start the preview with `npm run dev -- -p 12000` and open `/moments`.
