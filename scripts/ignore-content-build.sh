#!/usr/bin/env bash
# Vercel exit 0 = skip, 1 = build. Any uncertainty or non-content change builds normally.
# Keep publishing /app-snapshot.json for installed production apps until all clients migrate.
[[ ${IKAHIVE_SKIP_CONTENT_BUILDS:-} == 1 ]] || exit 1
[[ ${VERCEL_ENV:-} == production ]] || exit 1
base=${VERCEL_GIT_PREVIOUS_SHA:-}
[[ $base =~ ^[0-9a-f]{40}$ ]] || exit 1
git cat-file -e "$base^{commit}" 2>/dev/null || exit 1
changes=$(git diff --name-only "$base" HEAD) || exit 1
[[ -n $changes ]] || exit 1
while IFS= read -r path; do
  case "$path" in
    contents.json|videos.json|youtube_lives.json|catalog.json|shorts_ids.json|data/shorts-originals.json|data/collector-cursor.json|data/youtube-channels.json|data/pending-verification.json|data/quarantine.json|data/identity-review.json|data/identity-excluded.json|data/websub-quota.json|data/uploader-map.json) ;;
    *) exit 1 ;;
  esac
done <<< "$changes"
exit 0
