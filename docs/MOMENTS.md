# IKAHIVE Moments — 0.1.2 Preview

`/moments` is the photo archive of IVE and KiiiKiii. It is a separate route, data
set, collector and snapshot inside the existing `IKAHIVE-Web` repository. The
video archive, the Android snapshot, the YouTube quotas and the release notes are
not touched.

- Preview branch: `feature/moments-preview`
- Preview mode: every stored photo is a generated placeholder still
  (`data_mode: "preview"`), not a real photograph.
- Publication gate: no merge to `main`, no production deploy and no live photo
  collection before the owner approves.

## Routes

| Route | Behaviour |
| --- | --- |
| `/moments` | 50/50 IVE · KiiiKiii hero, full archive |
| `/moments/IVE` | IVE pane expanded, archive filtered |
| `/moments/KiiiKiii` | KiiiKiii pane expanded, archive filtered |
| `/moments/<unknown>` | 404 |
| `/moments-snapshot.json` | sanitised archive for future clients |
| `/moments-version.json` | 175-byte version probe |

Selecting a hero pane expands it (`1.72fr / 0.62fr`) and updates the URL with
`history.replaceState`, so the transition is instant and the address stays
shareable. Group links in the header use real navigation.

Query parameters keep filters shareable: `?member=장원영&source=instagram&q=겨울`.

## Features

- SNS-style masonry archive. Each card can slide its own carousel without
  opening the viewer; the card counter shows `3 / 6`.
- Member classification for all 11 members, source classification for
  Instagram, X and Berriz, and combined filters (group, member, source, sort).
- Blank search box with Korean, English and Japanese aliases. Operators:
  `group:`, `member:`, `source:`, `account:`/`author:`, `after:`, `before:` and
  `@account`. Hashtags and `@account` are matched exactly.
- Original-quality viewer: `original-*.svg` (1200×1500) is displayed, never the
  thumbnail. Zoom 1×–3×, arrow keys, Home/End, swipe, thumbnail strip, Esc,
  byte size, dimensions and SHA-256 are shown.
- Post-level dedupe: one post keeps one card even when the same URL/ref is seen
  twice; carousel images are merged, conflicting captions/bytes are refused.
- Light and dark theme, Korean and English UI, both persisted in `localStorage`
  (`ikahive-moments-theme`, `ikahive-moments-locale`). A boot script applies the
  theme before the first paint.
- Responsive: 4 / 3 / 2 masonry columns, stacked hero on phones, filter drawer on
  phones, full-height viewer that scrolls inside itself.
- Policy panel with mode, counts, grant table, official accounts and snapshot
  version; the preview strip is visible on every Moments screen.

## Isolation from the video archive

- New files live under `app/moments/`, `scripts/moments/`, `data/moments/`,
  `public/moments-media/` and `public/moments-*.json`.
- `app/moments/moments.css` is scoped to `.moments-root`; it never redefines
  `:root`, `body`, `--bg-*` or `--text-*`.
- No Moments module imports `app/catalog.ts`, `app/contents.json` data or the
  YouTube collectors. Moments makes no YouTube API call, so the 9,266-unit
  daily quota is unchanged.
- The only existing-file edits are the `MOMENTS` entry link in
  `app/gallery.tsx`, the additive `moments:*` npm scripts and this branch's
  documentation/workflow.
- `/app-snapshot.json` (Android) is not modified. Moments has its own
  `/moments-snapshot.json` and version file.

## Data contract

`data/moments/photos.json` schema 1:

```json
{
  "schema": 1,
  "data_mode": "preview",
  "generated_at": "2026-12-26T22:00:00+09:00",
  "posts": [
    {
      "id": "mom-ive-ig-001",
      "source": "instagram",
      "account": "ivestarship",
      "group": "IVE",
      "members": ["장원영"],
      "posted_at": "2026-12-24T18:10:00+09:00",
      "date": "2026-12-24",
      "permission_ref": "grant-preview-instagram-ive",
      "media": [
        {
          "original": { "path": "/moments-media/ive-ig-001/original-01.svg", "bytes": 1810, "sha256": "…", "transcoded": false, "placeholder": true },
          "thumb": { "path": "/moments-media/ive-ig-001/thumb-01.svg", "bytes": 900, "sha256": "…" }
        }
      ],
      "verification": { "status": "preview", "method": "preview-placeholder" }
    }
  ]
}
```

Rules enforced by both `scripts/moments/model.py` and `app/moments/moments-contract.ts`:

- `date` is the Asia/Seoul calendar day of `posted_at`; `posted_at` keeps the
  exact instant with an offset.
- Originals: `transcoded: false`, positive bytes, SHA-256, long edge ≥ 1000px,
  path under `/moments-media/`. Thumbnails are separate files and strictly
  smaller.
- Live rows need an `https` `post_url` on the source host, an unmodified source
  URL, and an active grant. Preview rows must not claim a URL.
- Every tagged member needs evidence in the caption/hashtags/account name, and
  must belong to the post's group.
- One post per identity (`post_url`, else source/account/ref, else body key).

## Permission model

`data/moments/permission-registry.json` is the only authority.

| Basis | Meaning | Live allowed |
| --- | --- | --- |
| `preview-placeholder` | synthetic stills, no real photo | never |
| `official-account` | owner/permission confirmed by the platform account check | active + `account_verified` + unexpired only |
| `explicit-license` | written licence on file | active + unexpired only |

All six official-account grants are `pending-review` in this preview. The six
preview grants are `active` but cover only placeholder rows. Therefore a live
build admits zero rows today — by design.

Activation is explicit and per account:

```bash
python3 -m scripts.moments.verify_accounts --allow-network
python3 -m scripts.moments.verify_accounts --allow-network --apply --reviewer "<owner>"
```

## Commands

```bash
python3 -m scripts.moments.seed_preview      # regenerate preview stills + photos.json
python3 -m scripts.moments.verify --write    # bytes, posts, permissions, duplicates
python3 -m scripts.moments.verify_accounts   # offline account report
python3 -m scripts.moments.refresh --mode auto --write
python3 -m scripts.moments.collect --mode live --source instagram \
  --group IVE --input export.json --dry-run
node scripts/moments_snapshot.mjs            # public/moments-snapshot.json + version
npm run moments:check                        # typecheck + contracts + verify + snapshot
CHROME_NO_SANDBOX=1 npm run moments:e2e      # 16 browser checks, PC + mobile
npm run moments:smoke                        # HTTP checks against a running server
```

In this container the browser must use `localhost`, not `127.0.0.1`, because Next
dev blocks cross-origin dev resources. `npm run test:e2e` also needs
`CHROME_NO_SANDBOX=1`.

## Snapshot

`scripts/moments_snapshot.mjs` builds `public/moments-snapshot.json` from the
verified dataset, not from the UI. It refuses the build when a row is refused,
ids repeat, the archive is empty, or a member/group/media contract fails. The
version is the first 40 hex characters of a canonical SHA-256 over posts,
sources, grants and `data_mode`, so it is stable across runs and changes exactly
when content changes.

`public/moments-version.json` is the cheap probe a future app can read before
downloading the 68KB snapshot.

## Automatic refresh

`.github/workflows/moments-preview.yml` runs every six hours and on demand:

1. guard — skip cleanly when `data/moments/photos.json` is not on the branch;
2. `verify --write` — re-hash every original and thumbnail;
3. `refresh --mode auto --write` — rebuild the snapshot, report live grants;
4. Moments contracts (Node + Python);
5. commit `verification.json`, `moments-snapshot.json`, `moments-version.json`
   with a `git pull --rebase` retry loop.

Live collection is deliberately not automatic: it needs platform credentials,
an owner-confirmed grant and downloaded source bytes. `refresh` reports eligible
grants and exits without network access.

## Verification evidence

- `python3 -m scripts.moments.verify` → `OK: 27/27 posts, 79 images, failures=0`
- `python3 -m unittest discover -s scripts/moments/tests -t .` → 37 passed
- `node --test tests/moments-data.test.mjs tests/moments-ui.test.mjs` → 25 passed
- `node tests/moments-e2e.mjs` → 16 browser checks (PC 1440×900, mobile 390×844)
- `node tests/moments-smoke.mjs` → 7 HTTP checks
- Screenshots: `.agent_tmp/moments-evidence/` (gitignored build artifact)

## Approval gate

Do not merge `feature/moments-preview` into `main`, connect a production domain,
or replace the preview grants with live rows before the owner explicitly
approves this preview. After approval: activate grants, run live collection,
verify, rebuild the snapshot, then merge.
