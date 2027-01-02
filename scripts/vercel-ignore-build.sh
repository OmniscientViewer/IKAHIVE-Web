#!/usr/bin/env bash
# Vercel runs this before a build. Exit 0 skips the build, exit 1 builds it.
# Data-only branches publish JSON consumed from GitHub, so a website preview for
# them only spends build minutes: beta-data is the content feed, live-metrics is
# the pulse/chart sample log. Both failed every run because a preview build also
# runs the archive tests.
set -u
case "${VERCEL_GIT_COMMIT_REF:-}" in
  beta-data|live-metrics)
    echo "skip: ${VERCEL_GIT_COMMIT_REF} is a data branch"
    exit 0
    ;;
esac
exit 1
