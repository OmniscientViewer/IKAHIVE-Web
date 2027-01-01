#!/usr/bin/env bash
# Hand the direct worker's local patch to the same validated publisher path.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python scripts/archive_publish.py publish-local --patch .archive-ops/patch.json
