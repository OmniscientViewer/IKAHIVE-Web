# Web installed dependency evidence (source review only)

Date: 2026-12-23 KST. Source review baseline: `06fd428393cfea07b142dedf3e7793149a34918d`.
Local inspection was performed on the successfully built isolated source review on Linux x64, with
installed dependencies from the matching lockfile. The new CI step repeats the inventory after
a clean `npm ci` and isolated build. No live content, credentials or dependency binaries are published.

## Scope and counts

| Metric | Local evidence |
|---|---:|
| Lockfile package entries (all dev/optional/platform variants included) | 144 |
| Lock entries not marked dev-only (runtime candidates) | 73 |
| Installed packages, including dev tools | 61 |
| Installed runtime candidates | 30 |
| Installed dev-only entries | 31 |
| Installed entries flagged for manual review | 9 |
| Next compiled-subtree notice-file fingerprints | 130 |
| Next server file-trace manifests inspected | 8 |
| Installed top-level package roots referenced by those server traces | 2 |

The two traced roots are `next@16.5.3` and `@swc/helpers@0.5.24`. This is **not**
a count of all shipped code: Next may bundle source, client modules, vendored libraries and native
assets not identifiable in these server traces. Runtime candidate means not marked dev-only in
the lock; it is not proof that a package is needed at runtime or included in a release.

## Installed runtime-candidate declarations

The license column is package/lock metadata, not a legal conclusion. A root notice-file count is
the number of files detected by the scanner, not the number of licenses or rights holders.

| Package | Version | Declared license | Root notice files | Review flag |
|---|---|---|---:|---|
| `@floating-ui/core` | 1.8.1 | MIT | 1 | No automated flag |
| `@floating-ui/dom` | 1.8.1 | MIT | 1 | No automated flag |
| `@floating-ui/utils` | 0.2.13 | MIT | 1 | No automated flag |
| `@img/colour` | 1.1.0 | MIT | 1 | No automated flag |
| `@img/sharp-libvips-linux-x64` | 1.3.5 | LGPL-3.0-or-later | 0 | no-root-license-or-notice-file-found; manual-license-family-review |
| `@img/sharp-linux-x64` | 0.35.6 | Apache-2.0 | 1 | No automated flag |
| `@next/env` | 16.5.3 | MIT | 1 | No automated flag |
| `@next/safe-image-optimization` | 0.0.5 | MIT | 1 | No automated flag |
| `@next/safe-image-optimization-linux-x64-gnu` | 0.0.5 | MIT | 1 | No automated flag |
| `@next/swc-linux-x64-gnu` | 16.5.3 | MIT | 1 | No automated flag |
| `@swc/helpers` | 0.5.24 | Apache-2.0 | 1 | No automated flag |
| `@types/react` | 19.3.4 | MIT | 1 | No automated flag |
| `@vidstack/react` | 1.15.7 | MIT | 1 | No automated flag |
| `baseline-browser-mapping` | 2.11.45 | Apache-2.0 | 1 | No automated flag |
| `caniuse-lite` | 1.0.30001835 | CC-BY-4.0 | 1 | manual-license-family-review |
| `client-only` | 0.0.1 | MIT | 0 | no-root-license-or-notice-file-found |
| `csstype` | 3.2.4 | MIT | 1 | No automated flag |
| `detect-libc` | 2.1.2 | Apache-2.0 | 1 | No automated flag |
| `media-captions` | 1.0.4 | MIT | 1 | No automated flag |
| `nanoid` | 3.3.20 | MIT | 1 | No automated flag |
| `next` | 16.5.3 | MIT | 1 | No automated flag |
| `postcss` | 8.5.23 | MIT | 1 | No automated flag |
| `picocolors` | 1.1.1 | ISC | 1 | No automated flag |
| `react` | 19.3.1 | MIT | 1 | No automated flag |
| `react-dom` | 19.3.1 | MIT | 1 | No automated flag |
| `scheduler` | 0.28.0 | MIT | 1 | No automated flag |
| `semver` | 7.8.6 | ISC | 1 | No automated flag |
| `sharp` | 0.35.6 | Apache-2.0 | 1 | No automated flag |
| `source-map-js` | 1.3.0 | BSD-3-Clause | 1 | No automated flag |
| `styled-jsx` | 5.1.6 | MIT | 1 | No automated flag |

## Review priorities

- `@img/sharp-libvips-linux-x64@1.3.5`: LGPL-3.0-or-later metadata; no root notice file detected.
  Inspect its exact native library bundle and upstream notices, determine whether/how it is
  redistributed, and assess the conditions of LGPL §4 before distributing combined/binary work.
- `caniuse-lite@1.0.30001835`: CC-BY-4.0 metadata; retain appropriate attribution and license
  information and assess distribution of the database.
- Dev-only `lightningcss@1.33.0` and `lightningcss-linux-x64-gnu@1.33.0`: MPL-2.0.
  Check whether any covered files/binaries are redistributed and applicable source availability.
- Dev-only `graceful-fs@4.2.12`: BlueOak-1.0.0; review exact notices.
- No root license/notice file detected for `client-only` and the dev-only
  `@tailwindcss/oxide-wasm32-wasi`, its nested `@napi-rs/wasm-runtime` and
  `@tybys/wasm-util`. Absence here does not establish absence of a license.
- The Next compiled subtree contains separately vendored code. Its notice hashes are evidence
  of files, not an exhaustive component inventory. Before distributing a build, map actual
  server, client, native and vendored output to exact licenses and prepare complete notices.
- The proposed MIT license can cover only code the project operator has authority to license.
  It cannot grant rights to third-party source, names, logos, artwork, platform content or archive data.

## Reproduce

```sh
node --test tests/installed-license-evidence.test.mjs
node scripts/audit-installed-licenses.mjs /tmp/ikahive-source-review > web-installed-license-evidence.json
```

Run after the isolated source review's `npm ci` and `npm run build`. The JSON records actual
manifest declarations, path-level presence, file fingerprints and trace evidence; it neither
copies license text nor uploads dependency binaries. The read-only CI prints a compact summary.

References for follow-up (read actual terms and exact upstream notices):
- https://www.apache.org/licenses/LICENSE-2.0
- https://spdx.org/licenses/LGPL-3.0-or-later.html
- https://www.mozilla.org/en-US/MPL/2.0/FAQ/
- https://creativecommons.org/licenses/by/4.0/legalcode
- https://blueoakcouncil.org/license/1.0.0

**Public release decision: HOLD.** This is evidence and a review queue, not complete legal,
security or distribution approval.
