# Pre-publication audit report (initial pass)

Date: 2026-12-23
Scope: repository tree and visible configuration on the main branch. This is not a full Git-history secret scan, malware scan, legal opinion, or complete license audit.

## Confirmed repository observations

- The repository contains artist/member avatar files under `public/avatars/`.
- The repository contains album/artist cover files under `public/covers/`.
- The repository contains logos under `public/logo.png`, `public/logo-clear.png`, and `ikahive-logo.png`.
- The repository contains archive/catalog data such as `catalog.json`, `contents.json`, `videos.json`, `notices.json`, and files under `data/`.
- The repository contains external collection and synchronization scripts (for example `collect_*.py`, `fetch_*.py`, `sync_*.py`, and `watch_youtube.py`).
- The repository contains npm dependencies pinned through `package-lock.json`; direct dependencies include Next.js, React, React DOM, and Vidstack.

## Rights classification

Treat all bundled artist/member images, album covers, logos, fan-created materials, audiovisual works, and externally sourced archive data as excluded from the MIT grant until their specific source and redistribution permission are documented.

The presence of a file in the public repository does not establish permission to redistribute it.

## Required follow-up

- [ ] Record source URL, creator/rightsholder, license/permission, and allowed uses for every bundled image and media item.
- [ ] Remove or replace assets with unclear redistribution rights before a public source release, or keep them in a separate non-public content store.
- [ ] Identify data provenance for each catalog and archive dataset; distinguish factual metadata from copied expressive content.
- [ ] Review external collection scripts against each source service's terms and applicable law.
- [ ] Generate a complete direct and transitive npm dependency license report and preserve required notices.
- [ ] Scan all reachable Git history for secrets, private tokens, personal data, and accidental exports.
- [ ] Review GitHub Actions permissions, pinned action versions, and any configured secrets.
- [ ] Confirm the project operators have authority to license all original code and that contributor-owned code has suitable permission.

## Result

Initial pass found bundled materials that must not be presumed MIT-licensed. Public release readiness is therefore **not yet approved**. The source-code MIT draft is scoped to original code only and does not clear bundled content for redistribution.
