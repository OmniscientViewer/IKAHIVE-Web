#!/usr/bin/env bash
set -euo pipefail
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
start=$SECONDS
failed=0
metrics() {
  local parent= blob tree head
  local -a parents=()
  if git ls-remote --exit-code origin refs/heads/live-metrics >/dev/null; then
    git fetch -q --depth=1 origin refs/heads/live-metrics
    parent=$(git rev-parse FETCH_HEAD)
    git show "$parent:pulse.json" > pulse.json
    parents=(-p "$parent")
  fi
  timeout 55 python live_metrics.py
  blob=$(git hash-object -w pulse.json)
  tree=$(printf '100644 blob %s\tpulse.json\n' "$blob" | git mktree)
  head=$(git commit-tree "$tree" "${parents[@]}" -m "Record verified chart and view samples")
  git push origin "$head:refs/heads/live-metrics"
}
archive() {
  log="$RUNNER_TEMP/watch-$1.log"
  timeout 150 python watch_youtube.py 2>&1 | tee "$log" || { failed=1; git restore --worktree -- contents.json videos.json youtube_lives.json notices.json catalog.json shorts_ids.json data/release-notes.json; return 0; }
  if [[ $1 == 4 ]]; then
    timeout 90 python scan_repair_thumbnails.py --repair || echo "::warning::Thumbnail repair deferred"
  fi
  # Authoritative durations (Data API), confirmed merged sessions, then the audit.
  timeout 120 python youtube_duration.py --apply || echo "::warning::Duration verification deferred; last verified values preserved"
  timeout 90 python youtube_description.py --apply || echo "::warning::Description verification deferred; last known descriptions preserved"
  timeout 60 python berriz_policy.py --apply || echo "::warning::Berriz session application deferred"
  timeout 120 python audit_content.py >/dev/null || echo "::warning::Content audit deferred"
  git add contents.json videos.json youtube_lives.json notices.json catalog.json shorts_ids.json data/release-notes.json data/content-audit.json data/berriz-review.json data/berriz-sessions.json
  if ! git diff --cached --quiet; then
    git commit -m "Add newly detected YouTube videos"
    git push origin HEAD:main || (git pull --rebase origin main && git push origin HEAD:main)
  fi
  grep -E '^(new [0-9]|added [0-9]|radar (candidates|accepted) )' "$log" >> "$GITHUB_STEP_SUMMARY" || true
  if grep -Eq '^(::warning::RSS unavailable|::warning::No search results returned|notices failed:)' "$log"; then
    echo "::warning::Incomplete archive check"
    failed=1
  fi
}
for i in 0 1 2 3 4; do
  delay=$((start + i*60 - SECONDS))
  if (( delay > 0 )); then sleep "$delay"; fi
  if (( delay < -50 )); then continue; fi
  echo "### $1 · $(date -u '+%H:%M UTC')" >> "$GITHUB_STEP_SUMMARY"
  if [[ "$1" == metrics ]]; then
    (metrics) &
    pid=$!
    wait "$pid" || failed=1
  else
    archive "$i"
  fi
done
exit "$failed"
