# Moments preview data — synthetic stills only

This preview does **not** contain a single real photograph. Every image under
`public/moments-media/` is a generated SVG placeholder.

## Why

The preview must prove the archive, filters and original-quality viewer without
claiming a licence that has not been granted. Real photos remain uncollected
until the owner confirms each official account.

## What is generated

`python3 -m scripts.moments.seed_preview` writes:

- 27 posts (IVE 13, KiiiKiii 14) across Instagram 13, X 8, Berriz 6;
- 79 stills: one 1200×1500 `original-NN.svg` and one 360×450 `thumb-NN.svg`
  per image, 158 files in total;
- each file carries `IKAHIVE MOMENTS`, the group, the source, a serial such as
  `KII-IG-014-02` and `NOT A REAL PHOTO — PERMISSION NOT YET GRANTED`;
- `data/moments/photos.json` records the exact byte count and SHA-256 of every
  file, so any edit is detected.

The generator is deterministic: the same slug and index produce the same bytes,
and the serial makes each still unique. The archive has no duplicate image
bytes.

## Honesty markers

- `data_mode: "preview"` on the dataset.
- `preview: true` on every post, `post_url: null`.
- `verification.status: "preview"`, `method: "preview-placeholder"`.
- `grant-preview-*` permissions are the only grants the rows may reference.
- The UI shows a preview strip, a `0.1.2 PREVIEW` badge and a `Preview` mode line
  in the policy panel on every screen.
- A preview dataset cannot be verified or built as live: the contract refuses
  placeholder bytes, missing source URLs and preview grants in live mode.

## Replacing with real photos

1. Owner confirms the official account (`verify_accounts --apply`).
2. Collect real posts through `scripts.moments.collect` with the active grant.
3. The collector downloads originals unchanged, stores dimensions/bytes/SHA-256
   and writes thumbs separately.
4. Run `verify --write`, then the snapshot builder. Preview stills are removed
   with `--prune-preview` on the first live collection.
5. Do not hand-edit `photos.json` or any file under `public/moments-media/`.
