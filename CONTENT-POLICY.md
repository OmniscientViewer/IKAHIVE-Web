# IKAHIVE content policy (mandatory)

These rules govern every automated change to `videos.json`, `youtube_lives.json`,
`contents.json` and anything derived from them (PC web, mobile web, production
Android, Android LAB). They are enforced by code, by CI, and by this document —
not by chat instructions, so nobody has to restate them.

## 1. One authoritative dataset

* `videos.json`, `youtube_lives.json` and `contents.json` are the single source of
  truth. Clients never keep a second database or a private copy of metadata.
* Every record carries `video_id`, `title`, `date`, `thumbnail_url`, `duration`,
  `group`, `member`, `category`. Platform UI, playback and lifecycle stay
  independent.
* Schema changes are additive and backward compatible. New fields must be
  optional for existing readers (`duration_state`, `duration_source`,
  `duration_verified_at`, `duration_last_verified`, `berriz_session`,
  `source_broadcasts`).

## 2. Durations come from the video itself

* The only accepted duration is the real playback duration of the exact
  `video_id`, obtained from `videos.list?part=contentDetails&id=…` and parsed from
  ISO 8601 into **integer seconds** (`youtube_duration.py`).
* Never derive a duration from a title, thumbnail, thumbnail OCR, description,
  broadcast length, summed clips or a model guess.
* `yt-dlp-player` is a *measured* fallback used only when the Data API key is
  unavailable; the next Data API run always replaces it.
* Render `m:ss` or `h:mm:ss` (`0:02`, `2:07`, `52:20`, `1:05:30`) in the
  bottom-right of the thumbnail. `null` hides the badge; it never shows a guess.
* Live, upcoming, private, deleted and unfinalised videos hide the badge and are
  refreshed later. `P0D`/`PT0S` placeholders are never published as `0:00`.
* A failed lookup changes nothing. `duration_last_verified` keeps the history.
* Publishing is atomic (`os.replace`) and only happens when the whole dataset
  validates.

## 3. Merged Berriz sessions

* Interrupted broadcasts that were restarted several times become one archive
  upload. The confirmed session lives in `data/berriz-sessions.json`.
* Representative title = owner-confirmed title, else the earliest source title.
  Representative date = earliest source start. Video id = the final upload.
  Duration = that final upload's real duration (never a 0:02 clip, never the sum).
* Automation never merges on "same member, same date". Ambiguous groups are
  written to `data/berriz-review.json` for the admin.
* Owner titles, grouping and category decisions are never overwritten — except
  that a group is always derived from the verified member roster. A word in a
  title never decides a group: `이브` is Christmas Eve in Korean, so
  "261224 이브 || 수이 Berriz Live" is 수이 of KiiiKiii, not IVE.
* If a registry entry declares a group that contradicts the roster, the roster
  wins, the title stays verbatim and the record is flagged for review. An unknown
  member keeps whatever group the session declares.

## 4. Collection, recovery and quota

* `watch_youtube.py` detects new uploads from the registered channels; the
  `Auto sync` workflow runs it every 5 minutes on `main`, and `Update videos`
  runs the full pass daily at 19:00 UTC.
* Only new ids are processed; verified durations are reused for 30 days unless
  the video changes. Requests are batched 50 ids at a time and capped by
  `--max-requests`.
* Transient failures keep the last good data, log a warning and retry on the next
  run. A run that cannot publish leaves the previous dataset untouched.
* Credentials stay server-side (`YOUTUBE_API_KEY` is a Actions secret). No page
  render calls the API.
* Expected publication delay: up to ~5 minutes for detection plus the duration
  step, when Actions is healthy. Nothing is promised faster than that.

## 5. Classification

Reuse the existing rules and rosters. A Short is never inferred from a short
duration alone; it comes from the shorts data. Missing evidence means the field
stays `null` and the case is flagged, never invented.

## 6. Enforcement

* `python3 -m unittest test_youtube_duration test_berriz_policy`
* `node --test tests/duration-format.test.mjs`
* `python3 audit_content.py` (writes `data/content-audit.json`)
* `web-validation` runs the suites; `Auto sync` / `Update videos` run the
  pipeline. A change that weakens these checks is rejected in review.
