#!/usr/bin/env bash
# Single WebSub lane: reserve one daily (Pacific-time) API unit before making a call.
# No network request on malformed/known-only events. Scheduled recovery is independent.
set -euo pipefail
export TZ=America/Los_Angeles
cd "$(git rev-parse --show-toplevel)"
python quota_plan.py --check
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
day=$(date +%F)
ledger=data/websub-quota.json
for try in 1 2 3; do
  git fetch -q origin main
  git reset --hard origin/main
  # A previously collected ID does not need another API call or a quota reservation.
  if ! python - <<'PY'
import os, sys
from scripts.websub_incremental import ids_from_payload, Collector
from youtube_api import Client
try:
    ids = ids_from_payload(os.environ.get('WEBSUB_VIDEO_IDS', '[]'))
except ValueError:
    sys.exit(1)
sys.exit(0 if set(ids) - Collector(Client('unused', budget=0)).known else 1)
PY
  then exit 0; fi
  python - "$day" "$ledger" <<'PY'
import json, sys, pathlib
from quota_plan import JOBS
p = pathlib.Path(sys.argv[2]); day = sys.argv[1]
try: old = json.loads(p.read_text())
except FileNotFoundError: old = {}
count = old.get('reserved', 0) if old.get('day') == day else 0
if count >= JOBS['websub']['budget']:
    sys.exit('WebSub daily budget exhausted; scheduled recovery continues')
p.write_text(json.dumps({'day':day,'reserved':count+1})+'\n')
PY
  git add "$ledger"
  git commit -m 'Reserve one WebSub API unit'
  if git push origin HEAD:main; then break; fi
  [[ $try != 3 ]] || exit 1
done
python scripts/websub_incremental.py
# Recompute derived maps only if a new archive row actually changed.
if ! git diff --quiet -- contents.json videos.json youtube_lives.json catalog.json shorts_ids.json; then
  python shorts_original.py --apply
  python scripts/refresh_uploader_map.py
fi
# Include held/review changes as well as validated additions.
git add contents.json videos.json youtube_lives.json catalog.json shorts_ids.json data/shorts-originals.json data/identity-review.json data/quarantine.json data/fan-live-block.json data/uploader-map.json
if ! git diff --cached --quiet; then
  git commit -m 'Collect verified WebSub upload IDs'
  # Never overwrite a concurrently collected archive. Retry a bounded number of
  # times; the normal five-minute sweep recovers the ID if all attempts lose.
  pushed=0
  for attempt in 1 2 3; do
    if git push origin HEAD:main; then pushed=1; break; fi
    if ! git pull --rebase --autostash origin main; then
      git rebase --abort >/dev/null 2>&1 || true
      break
    fi
  done
  if [[ $pushed != 1 ]]; then
    echo '::error::WebSub archive push failed after three attempts' >&2
    exit 1
  fi
fi
