# Pre-publication audit report

Date: 2026-12-23
Scope: repository tree, package-lock metadata, visible workflow configuration, and CI checks on the open-source review branch. This is not a legal opinion or a guarantee that all possible secrets or rights issues have been identified.

## Confirmed repository observations

- The repository contains artist/member avatar files under `public/avatars/`.
- The repository contains album/artist cover files under `public/covers/`.
- The repository contains logos under `public/logo.png`, `public/logo-clear.png`, and `ikahive-logo.png`.
- The repository contains archive/catalog data such as `catalog.json`, `contents.json`, `videos.json`, `notices.json`, and files under `data/`.
- The repository contains external collection and synchronization scripts.
- `package-lock.json` lists 144 package entries with license metadata, including dev-only and optional/platform variants (not a shipment count).

## CI verification completed

- Full Git history Gitleaks scan: **passed** in GitHub Actions run [51175629823](https://github.com/OmniscientViewer/IKAHIVE-Web/actions/runs/51175629823).
- Automated lockfile license inventory: **passed** in the same run.
- This means the configured scanner found no findings that caused the job to fail. It is not a guarantee against every secret type or false negative.

## Dependency license inventory findings

Observed license groups across all entries in the lockfile:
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
- [x] Run full-history Gitleaks scan on the Web repository (CI pass; see above).
- [ ] Manually review LGPL, MPL, CC-BY, and any optional platform dependency distribution.
- [ ] Review GitHub Actions permissions and third-party action pinning.
- [ ] Confirm authority to license all original code and contributor-owned code.

## Result

The Web review branch passed its configured full-history secret scan and lockfile license inventory. Bundled third-party materials still require source/permission review, and several dependency license families require manual verification. Public release readiness is **not approved** pending the remaining checks.


## Content inventory

A file-by-file path inventory is recorded in [CONTENT_ASSET_INVENTORY.md](CONTENT_ASSET_INVENTORY.md). It identifies tracked avatar/cover images, logos, archive datasets, collection scripts, and Android launcher artwork as requiring separate rights/provenance review. No media or data files were moved, deleted, or relicensed. The live site and main branch remain unchanged.

## Installed dependency follow-up

See [WEB_INSTALLED_LICENSE_EVIDENCE.md](WEB_INSTALLED_LICENSE_EVIDENCE.md) for the isolated Linux x64 installation, actual package manifests, notice fingerprints, and server file-trace evidence. This narrows the review queue but does not establish a full distribution BOM or release clearance.
