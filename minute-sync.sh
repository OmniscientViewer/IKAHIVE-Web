#!/usr/bin/env bash
set -euo pipefail
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
start=$SECONDS
failed=0
push_main() {
  local attempt
  for attempt in 1 2 3; do
    if git push origin HEAD:main; then return 0; fi
    if ! git pull --rebase --autostash origin main; then
      git rebase --abort >/dev/null 2>&1 || true
      return 1
    fi
  done
  return 1
}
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
FAST_UPLOAD_HANDLES="${FAST_UPLOAD_HANDLES:-@IVEstarship,@KiiiKiii_starship,@Omniscient_Viewpoint}"

archive() {
  log="$RUNNER_TEMP/watch-$1.log"
  rss_tick_down=0
  # A feed outage ends the RSS pass, not the tick. The Data API lanes below still
  # see the channels the feeds could not answer, and whatever they verify is
  # committed; the outage stays visible in the summary and in the exit status.
  timeout 150 python watch_youtube.py 2>&1 | tee "$log" || {
    rss_tick_down=1
    git restore --worktree -- contents.json videos.json youtube_lives.json notices.json catalog.json shorts_ids.json data/release-notes.json
  }
  if [[ $1 == 4 ]]; then
    timeout 90 python scan_repair_thumbnails.py --repair || echo "::warning::Thumbnail repair deferred"
  fi
  # YouTube answers the RSS feeds with 503 for runner addresses, so the group
  # channels and the Berriz operator are also read through the uploads playlist,
  # every second tick.
  if [[ -n "${YOUTUBE_API_KEY:-}" ]] && (( $1 % 2 == 0 )); then
    timeout 60 python api_collect.py --uploads --handles "$FAST_UPLOAD_HANDLES" \
      --per-channel 5 --budget 5 || echo "::warning::Fast upload check deferred"
  fi
  # Fan crews publish their own fancams; the lane reads the two crews waiting
  # longest and refuses live broadcasts and anything cut from one (fan_lane.py).
  # 25 newest uploads per channel cost the same one unit as five, so a crew that
  # posts a festival's worth of clips between visits loses none of them.
  if [[ -n "${YOUTUBE_API_KEY:-}" ]] && (( $1 == 0 )); then
    timeout 45 python api_collect.py --fan-uploads --fan-per-run 2 --per-channel 25 \
      --budget 3 --min-interval 175 || echo "::warning::Fan upload check deferred"
  fi

  # Every crew's feed is read each tick, for free, so a new fancam joins the
  # verification queue the moment it appears instead of waiting days for its
  # rotation turn. The drain below still applies the fan policy before anything
  # is published, and a fan live is still blocked forever.
  timeout 120 python scripts/fan_feed_sweep.py --limit 400 2>&1 | tail -1 | tee -a "$GITHUB_STEP_SUMMARY" \
    || echo "::warning::Fan feed sweep deferred"

  # Authoritative durations (Data API); a failed lookup keeps the last verified value.
  timeout 120 python youtube_duration.py --apply || echo "::warning::Duration verification deferred; last verified values preserved"
  # A broadcast upload held by a blocked watch page is settled here, at most
  # once an hour, so it does not wait for the daily sweep.
  if [[ -n "${YOUTUBE_API_KEY:-}" ]]; then
    timeout 60 python pending_verification.py --drain --budget 2 --min-interval 60 \
      || echo "::warning::Held-candidate verification deferred"
  fi
  # Whatever the feeds could not answer is read through the API instead, at
  # most once an hour and inside a fixed budget. Partial coverage is reported as
  # a warning and recorded; only a tick the API lane could not cover at all fails.
  fallback_log="$RUNNER_TEMP/rss-fallback.log"
  fallback_status=0
  timeout 120 python scripts/rss_fallback.py --apply \
    --budget "${RSS_FALLBACK_BUDGET:-24}" --min-interval 60 --per-channel 5 > "$fallback_log" 2>&1 \
    || fallback_status=1
  tail -1 "$fallback_log" >> "$GITHUB_STEP_SUMMARY"
  api_covered=$(sed -n 's/.*"rss_ok"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' "$fallback_log" | tail -1)
  api_covered=${api_covered:-0}
  if (( rss_tick_down || fallback_status )); then
    if (( api_covered > 0 )); then
      echo "::warning::RSS unavailable; the API lane covered $api_covered channel(s) and the verified rows were committed"
      echo "rss_partial=1 api_covered=$api_covered" >> "$GITHUB_STEP_SUMMARY"
    elif (( fallback_status )); then
      echo "::error::RSS fallback left channels unmeasured (see $fallback_log)"
      echo "rss_partial=1 api_covered=0" >> "$GITHUB_STEP_SUMMARY"
      failed=1
    else
      # The fallback is rate limited to once an hour; a tick it is not due for
      # has not failed, the uncovered channels stay queued for the next run.
      echo "::warning::RSS unavailable; the API lane is not due yet and keeps the uncovered channels queued"
      echo "rss_partial=1 api_covered=0 api_lane=not-due" >> "$GITHUB_STEP_SUMMARY"
    fi
  fi
  # A row that arrived without a description (the Berriz RSS lane used to drop
  # it) is repaired through the Data API before the catalog is rebuilt. A failed
  # lookup keeps the row untouched for the next tick, never blanking a good one.
  if [[ -n "${YOUTUBE_API_KEY:-}" ]]; then
    timeout 60 python3 scripts/backfill_missing_descriptions.py --apply \
      || echo "::warning::Description backfill deferred"
  fi
  python3 -c 'from unified import rebuild_catalog; rebuild_catalog()'
  python3 shorts_original.py --apply > /dev/null || echo "::warning::Shorts original links deferred"
  # The checked-in dictionary is verified against the archive on every push, so
  # new rows have to extend it in the same commit that adds them.
  python3 keyword_dictionary.py --apply > /dev/null || { echo "::warning::Keyword dictionary refresh deferred"; failed=1; }
  python scripts/refresh_uploader_map.py
  git add contents.json videos.json youtube_lives.json notices.json catalog.json shorts_ids.json data/release-notes.json data/collector-cursor.json data/youtube-channels.json data/pending-verification.json data/identity-review.json data/quarantine.json data/fan-live-block.json data/uploader-map.json data/shorts-originals.json data/on-air.json data/keyword-dictionary.json
  if ! git diff --cached --quiet; then
    git commit -m "Add newly detected YouTube videos"
    if push_main; then
      bash scripts/publish_content_feed.sh || { echo "::warning::Feed publication deferred to recovery"; failed=1; }
    else
      echo "::error::Archive push failed after three attempts; last good data remains published"
      failed=1
    fi
  fi
  grep -E '^(new [0-9]|added [0-9]|radar (candidates|accepted) )' "$log" >> "$GITHUB_STEP_SUMMARY" || true
  if grep -Eq '^(::warning::No search results returned|notices failed:)' "$log"; then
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
