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
  break
done
python scripts/websub_incremental.py
# Recompute derived maps only if a new archive row actually changed.
if ! git diff --quiet -- contents.json videos.json youtube_lives.json catalog.json shorts_ids.json; then
  python shorts_original.py --apply
  python scripts/refresh_uploader_map.py
fi
# Include held/review changes as well as validated additions. The archive itself
# is committed by archive-publish.yml, which applies this operations file on top
# of the newest main, so a concurrent sweep can never reject these ids.
python scripts/archive_ops.py capture --base "$(git rev-parse HEAD)" \
  --message 'Collect verified WebSub upload IDs'
