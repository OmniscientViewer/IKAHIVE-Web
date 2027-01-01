# Experimental direct upload collection — activation requires owner approval

The current live feed, web/app snapshot formats, channel identity gate,
duration/description checks, and scheduled recovery workflows remain in place.
The existing verified Vercel WebSub callback can optionally send the video IDs
to a warm HTTPS worker. A 204 from the worker acknowledges successful collection
and publication (including a validated no-op); any other response or timeout
falls back to the existing GitHub dispatch. GitHub still stores the canonical
archive and paired beta/production feeds. No separate database or APK is needed.

## Isolated pre-deployment test

Run `python scripts/test_websub_direct_replay.py` from a committed checkout.
It creates temporary local main and beta-data refs, supplies synthetic API and
Shorts responses, runs the unchanged collector gates and publishes both channels.
No production Git transport or real YouTube API call is used. The replay checks
a normal video, a Short, a Berriz video, deduplicated retry, one reservation,
existing data preservation, and the matching snapshot/manifest pairs.

## Prerequisites (not part of a preview)

- A trusted **always-on Linux host** with Git, Python 3.12 and Node 24, and
  outbound access to GitHub and YouTube Data API. This may be an existing host
  or an owner-operated machine if uptime permits; no hosting is provisioned
  by this change. Do not assume that a sleeping PC can deliver 60-second updates.
- A dedicated clone of the canonical repository, not a developer's checkout.
  The worker resets only this clone to current main as part of the existing
  ingestion script. Grant non-interactive repository write credentials with
  only the necessary repository contents permission. Keep credentials external
  to the checkout. Do not use a broad personal token.
- Use a TLS-terminating reverse proxy with a 30+ second upstream deadline and
  small body/rate limits. The default worker listener is loopback-only; do not
  expose the plain HTTP worker or its bearer token to the public internet.
- Reuse the project's YouTube API key and the existing shared 100-unit WebSub
  reservation, not a new quota allocation.

## Owner-approved activation

1. Merge only after the isolated replay, existing web validation and owner
   acceptance. Deploy the reviewed code; keep the GitHub scheduled recovery
   path untouched. Clone canonical main on the dedicated worker machine.
2. In that dedicated clone only, run `git config --local ikahive.directworker true`.
3. Through the host's secret manager, set `IKAHIVE_DIRECT_WORKER_ENABLED=1`,
   `YOUTUBE_API_KEY`, and a generated random `WEBSUB_DIRECT_TOKEN` (32+ chars).
   Start this command under your existing service supervisor:
   ```sh
   python scripts/websub_direct_worker.py --checkout /path/to/dedicated/IKAHIVE-Web
   ```
   Serve `/ingest` via HTTPS; use `/health` for process liveness only, not an
   upload verification. Use private network access/rate limiting where possible.
4. In the Web project's **server-only** environment, set `WEBSUB_DIRECT_URL`
   to the worker's HTTPS `/ingest` endpoint and `WEBSUB_DIRECT_TOKEN` to the
   same secret. Keep `GITHUB_DISPATCH_TOKEN`, existing hub secret and callback
   URL intact. Do not expose any secret with a NEXT_PUBLIC_ prefix.
   The owner-approved Actions fast dispatch is now enabled by default even
   without a direct worker; explicitly set the repository variable
   IKAHIVE_WEBSUB_FAST=false to fall back to the old full watch path.
5. Verify a real new public upload. Record YouTube published_at, callback
   receipt, worker completion, paired feed availability, PC/mobile UI update
   and foreground/resumed app update separately. A mocked replay is not a
   real upload, and a 204 alone is not proof that a specific video was published
   (unrelated, duplicate, private and unfinished uploads are correctly omitted).
   Monitor quota, retries, late events, raw feed/CDN delay and cleanup.
6. Disable immediately by removing the two direct environment variables and
   redeploying the callback if direct processing fails. Stop the worker. The
   old callback and recovery workflows resume without a database migration.

The worker bounds the combined ingest/publish process group to 35 seconds,
uses a non-blocking checkout lock, and returns 503 on contention, error or
timeout. The webhook waits at most 40 seconds before existing dispatch fallback.
A timed-out worker can have already reserved an API unit or committed validated
data; recovery reads latest main, and reservations/IDs remain deduplicated at
the existing Git-backed gates. External Shorts format checks are also kept intact rather than guessing the
video type when a source is slow. External notifications and HTTP caches can still
delay visibility; 60 seconds is a target, never a guaranteed SLA.
