# Pre-publication audit report (initial pass)

Date: 2026-12-23
Scope: repository tree, package-lock metadata, and visible workflow configuration. This is not a legal opinion or a complete Git-history secret scan.

## Confirmed repository observations

- The repository contains artist/member avatar files under `public/avatars/`.
- The repository contains album/artist cover files under `public/covers/`.
- The repository contains logos under `public/logo.png`, `public/logo-clear.png`, and `ikahive-logo.png`.
- The repository contains archive/catalog data such as `catalog.json`, `contents.json`, `videos.json`, `notices.json`, and files under `data/`.
- The repository contains external collection and synchronization scripts.
- `package-lock.json` lists 144 production/transitive package entries with license metadata.

## Dependency license inventory findings

Observed license groups in the current lockfile:
- MIT: 73
- Apache-2.0: 38
- LGPL-3.0-or-later: 10
- Apache-2.0 AND LGPL-3.0-or-later AND MIT: 1
- Apache-2.0 AND LGPL-3.0-or-later: 3
- MPL-2.0: 12
- 0BSD: 2
- ISC: 2
- BSD-3-Clause: 1
- CC-BY-4.0: 1
- BlueOak-1.0.0: 1

The LGPL entries are primarily sharp/libvips platform packages; MPL entries include lightningcss platform packages. These are not automatically incompatible with MIT, but redistribution and use obligations must be reviewed, and notices/source-offer obligations may apply depending on the exact component and distribution method. The CC-BY entry requires attribution if the licensed database is redistributed. The lockfile metadata is a starting point, not a substitute for verifying upstream license texts and whether optional platform packages are actually shipped.

## Rights classification

Treat all bundled artist/member images, album covers, logos, fan-created materials, audiovisual works, and externally sourced archive data as excluded from the MIT grant until their specific source and redistribution permission are documented.

## Required follow-up

- [ ] Record source URL, creator/rightsholder, license/permission, and allowed uses for every bundled image and media item.
- [ ] Remove or replace assets with unclear redistribution rights before a public source release, or keep them in a separate non-public content store.
- [ ] Identify data provenance for each catalog and archive dataset.
- [ ] Review external collection scripts against source service terms and applicable law.
- [x] Add automated lockfile license inventory to CI.
- [ ] Manually review LGPL, MPL, CC-BY, and any optional platform dependency distribution.
- [ ] Run full-history secret scanning on this PR and the Android repository; no secret-scanning API results are available from the current connector.
- [ ] Review GitHub Actions permissions and third-party action pinning.
- [ ] Confirm authority to license all original code and contributor-owned code.

## Result

Initial pass found bundled materials that must not be presumed MIT-licensed and several dependency license families needing manual review. Public release readiness is **not approved** pending the remaining checks.
