# Source-only review export (Web)

This is a staged separation mechanism, not a new public release. The production
tree, deployment, existing archive, and repository history are unchanged.
The original public repository may still expose previously tracked assets and
data; this tool does not remove that history or alter visibility.

## Export locally

From this review branch, using Node 24:

```sh
node scripts/export-code-review.mjs /tmp/ikahive-source-review
cd /tmp/ikahive-source-review
npm ci
npm run build
npm start -- --hostname 127.0.0.1
```

On Windows, replace the example destination with an unused folder outside the
checkout, e.g. `C:\Temp\ikahive-source-review` (the parent must already exist).
The exporter fails if the destination exists, is inside the checkout, or a
required source file is missing or symlinked. It never uploads the snapshot.

## What is separated

- Explicit filename allowlist of original application source and build files;
  new files are excluded until the allowlist is deliberately reviewed.
- No original archive JSON, captions/posts, covers, portraits, project logo
  files, .git history, environment files, collector scripts, scheduled jobs,
  CI workflows, production deployment config, or dependency installations.
- Ten newly generated, schema-compatible empty data files. Their names match
  reader expectations, not their production contents.
- Local stub replacements for archive RSS, live metrics, sync refresh,
  caption tracks, and aspect metadata; no automatic collection.
- Original generated flat-color PNG placeholder, no borrowed image. Export-only
  layout removes external font/resource links and cover fallbacks use the
  placeholder. Normal production sources remain untouched.
- Private npm manifest with local-only dev/build/start/typecheck commands,
  original locked dependency list, and SHA-256 manifest covering every file
  in the export except the manifest itself.

This review version has six application tabs with empty archive results.
Real video playback, artist artwork, live metrics, captions, aspect lookup,
production data operations, and full production regression tests are outside
its scope. The source still contains artist references, UI wordmarks, platform
symbols and player/navigation integration code. It is not an anonymized
general-purpose application, an offline sandbox, or proof of rights clearance.

## Validate

```sh
node --test tests/code-review-export.test.mjs
node scripts/smoke-code-review.mjs /tmp/ikahive-source-review
```

The export tests use synthetic sentinel files to check exclusions, deterministic
file hashes, unchanged input files, and rejection of conflicting or symlinked
paths. The smoke script requires a successfully built review output, checks the
six initial tab URLs and four generated local API routes over localhost, and
shuts its local server down. The separate read-only GitHub Actions workflow
builds the export independently; it never uploads an artifact or deploys it.

## Release gate

Before any public source release, separately approve the remaining embedded
branding and rights scope; review dependency notices and obligations for the
actual distributed package; re-run secret scans of the export and any new
repository; choose approved content fixtures. Do not publish the review export
or change repository visibility/history without an explicit decision. Android
source export is a separate follow-up.
