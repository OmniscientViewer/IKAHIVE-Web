import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');

// The tick is driven through stand-in commands: `python` answers as the RSS and
// API lanes do during an outage, `git` records what the tick tried to publish,
// and `sleep` returns at once so the five ticks do not take five minutes.
function sandbox({ watchExit, fallbackExit, rssOk, fallbackSummary }) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rss-outage-'));
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  mkdirSync(path.join(dir, 'scripts'));
  copyFileSync(path.join(root, 'minute-sync.sh'), path.join(dir, 'minute-sync.sh'));
  writeFileSync(path.join(dir, 'scripts', 'publish_content_feed.sh'), '#!/usr/bin/env bash\nexit 0\n');
  const calls = path.join(dir, 'calls.log');
  const gitCalls = path.join(dir, 'git.log');
  writeFileSync(calls, '');
  writeFileSync(gitCalls, '');

  const summary = fallbackSummary ?? `{"fallback":"${rssOk ? 'covered' : 'partial'}","channels":${rssOk},"rss_ok":${rssOk},"uncovered":${rssOk ? 0 : 2},"units_used":${rssOk},"added":0,"rss_status":"down"}`;
  const python = `#!/usr/bin/env bash
echo "$*" >> ${calls}
case "$*" in
  *watch_youtube.py*) echo "rss failed: @IVEstarship HTTP Error 503: Service Unavailable"; exit ${watchExit} ;;
  *rss_fallback.py*) echo '${summary}'; exit ${fallbackExit} ;;
esac
exit 0
`;
  const git = `#!/usr/bin/env bash
echo "$*" >> ${gitCalls}
case "$1 $2" in
  "diff --cached") exit 1 ;;
esac
exit 0
`;
  for (const name of ['python', 'python3']) writeFileSync(path.join(bin, name), python);
  writeFileSync(path.join(bin, 'git'), git);
  writeFileSync(path.join(bin, 'sleep'), '#!/usr/bin/env bash\nexit 0\n');
  for (const name of ['python', 'python3', 'git', 'sleep']) chmodSync(path.join(bin, name), 0o755);
  return { dir, bin, calls, gitCalls, summary: path.join(dir, 'summary.md') };
}

function runTick(options) {
  const box = sandbox(options);
  const result = spawnSync('bash', [path.join(box.dir, 'minute-sync.sh'), 'archive'], {
    cwd: box.dir,
    env: {
      ...process.env,
      PATH: `${box.bin}:${process.env.PATH}`,
      RUNNER_TEMP: box.dir,
      GITHUB_STEP_SUMMARY: box.summary,
      YOUTUBE_API_KEY: 'test-key',
    },
    encoding: 'utf8',
  });
  const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  return { ...box, result, calls: read(box.calls), git: read(box.gitCalls), summary: read(box.summary) };
}

test('an RSS outage keeps the API lanes, the rebuild and the handoff in the same tick', () => {
  const run = runTick({ watchExit: 1, fallbackExit: 1, rssOk: 21 });
  assert.equal(run.result.status, 0, run.result.stderr);
  assert.match(run.calls, /api_collect\.py --uploads/);
  assert.match(run.calls, /pending_verification\.py --drain/);
  assert.match(run.calls, /rss_fallback\.py --apply/);
  assert.match(run.calls, /rebuild_catalog/);
  assert.match(run.calls, /archive_ops\.py capture/);
  assert.doesNotMatch(run.git, /push origin HEAD:main/);
  assert.match(run.summary, /rss_partial=1 api_covered=21/);
  assert.doesNotMatch(run.result.stdout + run.result.stderr, /::error::RSS fallback/);
});

test('a tick the API lane cannot cover still fails and says so', () => {
  const run = runTick({ watchExit: 1, fallbackExit: 1, rssOk: 0 });
  assert.notEqual(run.result.status, 0);
  assert.match(run.result.stdout + run.result.stderr, /::error::RSS fallback left channels unmeasured/);
  assert.match(run.summary, /rss_partial=1 api_covered=0/);
});

test('a tick the rate-limited API lane is not due for warns instead of failing', () => {
  const run = runTick({
    watchExit: 1,
    fallbackExit: 0,
    rssOk: 0,
    fallbackSummary: '{"skipped":"interval","rss_status":"down","rss_ok":0}',
  });
  assert.equal(run.result.status, 0, run.result.stderr);
  assert.doesNotMatch(run.result.stdout + run.result.stderr, /::error::RSS fallback/);
  assert.match(run.result.stdout + run.result.stderr, /::warning::RSS unavailable; the API lane is not due yet/);
  assert.match(run.summary, /rss_partial=1 api_covered=0 api_lane=not-due/);
  assert.match(run.calls, /archive_ops\.py capture/);
});

test('healthy feeds record no partial status', () => {
  const run = runTick({ watchExit: 0, fallbackExit: 0, rssOk: 23 });
  assert.equal(run.result.status, 0, run.result.stderr);
  assert.match(run.calls, /archive_ops\.py capture/);
  assert.doesNotMatch(run.summary, /rss_partial/);
});
