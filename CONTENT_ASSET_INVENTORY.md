# Content and asset separation inventory

Date: 2026-12-23
Scope: tracked file paths on the current `main` branch. This inventory classifies likely third-party or externally sourced materials for rights review; it does not establish ownership, permission, or infringement.

## Website media assets

### Artist/member avatars

Tracked under `public/avatars/`:
- 가을.webp
- 레이.webp
- 리즈.webp
- 수이.webp
- 아이브.webp
- 안유진.webp
- 이서.webp
- 이솔.webp
- 장원영.webp
- 지유.webp
- 키야.webp
- 키키.webp
- 하음.webp

### Album, artist, and member covers

Tracked under `public/covers/`:
- ive-afterlike.jpg
- ive-allnight.jpg
- ive-eleven.jpg
- ive-empathy.jpg
- ive-ive.jpg
- ive-looks.jpg
- ive-lovedive.jpg
- ive-mine.jpg
- ive-revive.jpg
- ive-secret.jpg
- ive-switch.jpg
- kiii-dancing.jpg
- kiii-delulu.jpg
- kiii-goon.jpg
- kiii-uncut.jpg
- kiii-why.jpg
- liz-heavy.jpg
- liz-snow.jpg
- liz-tunnel.jpg
- yujin-salt.jpg
- yujin-sunny.jpg

### Logos

- `ikahive-logo.png`
- `public/logo-clear.png`
- `public/logo.png`
- `public/로고.jpg`

All of the above should be treated as **excluded from the MIT grant** until the creator, source, and redistribution permission are documented. The project logo may be project-created, but its authorship and rights still need confirmation.

## Archive and external-source data

The following tracked files contain archive metadata and/or externally sourced content fields and need provenance review:

- `catalog.json`
- `contents.json`
- `videos.json`
- `notices.json`
- `data/awards-archive.json`
- `data/chart-rankings.json`
- `data/music-archive.json`
- `data/mv-views.json`
- `data/release-notes.json`

Some records contain YouTube video IDs, external thumbnail URLs, titles, descriptions, channel names, and post text. Prefer linking or embedding content from the original platform under its terms rather than republishing downloaded media. Factual metadata and copied expressive text may have different legal treatment; review field-by-field.

## Collection and synchronization code

Scripts such as `collect_*.py`, `fetch_*.py`, `sync_*.py`, and `watch_youtube.py` are software code and may fall within the MIT code scope only if the project operators have authority to license them. Their operation must still comply with source-platform terms, access controls, privacy rules, and applicable law.

## Android bundled launcher assets

The Android app contains launcher icon resources under `app/src/main/res/mipmap-*/`. Their origin and redistribution rights have not yet been verified. Treat them as excluded from MIT until confirmed project-created or otherwise licensed.

## Required action before public source release

1. Create a per-file rights register with source URL, creator/rightsholder, permission/license, date checked, and allowed uses.
2. Confirm the project logo and Android launcher artwork are original or licensed for redistribution.
3. For assets without clear rights, replace them with original placeholders or move them out of the public source repository and serve them only where lawful permission exists.
4. Review archive data fields and remove copied media or text whose redistribution rights are unclear.
5. Do not infer that content is licensed merely because it is already present in a public repository.

## Current status

This inventory is a classification and worklist only. No media files or archive datasets were moved, deleted, or relicensed in this change. The live website and the `main` branch remain unchanged.
