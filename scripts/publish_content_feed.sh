#!/usr/bin/env bash
# The existing beta-data branch is the independent publication surface. The two
# channel manifests and snapshots are advanced together in ONE non-force push.
# Run only from main CI after verified archive commit, or from recovery workflow.
set -euo pipefail
[[ ${GITHUB_REF:-} == refs/heads/main ]] || { echo 'Feed publish disabled outside main'; exit 0; }
branch=beta-data
root=$(git rev-parse --show-toplevel)
cd "$root"
work=$(mktemp -d)
trap 'git worktree remove --force "$work/archive" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
export GIT_AUTHOR_NAME='github-actions[bot]' GIT_COMMITTER_NAME='github-actions[bot]'
export GIT_AUTHOR_EMAIL='41898282+github-actions[bot]@users.noreply.github.com' GIT_COMMITTER_EMAIL='41898282+github-actions[bot]@users.noreply.github.com'
for attempt in 1 2 3; do
  git fetch --depth=1 origin main
  archive=$(git rev-parse FETCH_HEAD)
  git fetch --depth=1 origin "$branch"
  previous=$(git rev-parse FETCH_HEAD)
  git worktree add --detach "$work/archive" "$archive"
  python "$root/scripts/refresh_uploader_map.py" --root "$work/archive" --check
  # Build both channels from the SAME immutable source, with the same validator.
  node "$root/scripts/publish_content_feed.mjs" "$work/archive" "$work/out" "$archive"
  git show "$previous:app-version.json" > "$work/previous-beta.json" || echo '{}' > "$work/previous-beta.json"
  git show "$previous:production/app-version.json" > "$work/previous-production.json" || echo '{}' > "$work/previous-production.json"
  if node "$root/scripts/publish_content_feed.mjs" --unchanged "$work/out" "$work/previous-beta.json" "$work/previous-production.json"; then
    echo 'Archive unchanged; no publication.'; exit 0
  fi
  # A direct worker and the scheduled publisher can overlap. If main advanced
  # while this snapshot was built, never deliberately publish the older source
  # on top of a feed that may already contain the newer one.
  latest=$(git ls-remote --exit-code origin refs/heads/main | cut -f1)
  if [[ "$latest" != "$archive" ]]; then
    git worktree remove --force "$work/archive"
    rm -rf "$work/out"
    continue
  fi
  # Keep beta branch history and working files, but replace all four JSON blobs atomically.
  export GIT_INDEX_FILE="$work/index"
  git read-tree "$previous^{tree}"
  for path in app-version.json app-snapshot.json production/app-version.json production/app-snapshot.json; do
    blob=$(git hash-object -w "$work/out/$path")
    git update-index --add --cacheinfo "100644,$blob,$path"
  done
  # Vercel reads vercel.json from the commit it builds, and this branch carries
  # its own tree, so the deploy filter only takes effect once it ships here.
  for path in vercel.json scripts/vercel-ignore-build.sh; do
    if blob=$(git rev-parse --verify --quiet "$archive:$path"); then
      git update-index --add --cacheinfo "100644,$blob,$path"
    fi
  done
  tree=$(git write-tree)
  unset GIT_INDEX_FILE
  head=$(git commit-tree "$tree" -p "$previous" -m "Publish verified content from ${archive:0:10}")
  if git push origin "$head:refs/heads/$branch"; then
    echo "Published $archive at $(date -u +%FT%TZ)"
    exit 0
  fi
  # Another publisher won the race: NEVER force push an older snapshot. Rebuild
  # from the newest main and branch heads before another attempt.
  git worktree remove --force "$work/archive"
  rm -rf "$work/out" "$work/index"
done
exit 1
