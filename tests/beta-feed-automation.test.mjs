import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { write } from '../scripts/build_app_snapshot.mjs';
const root = path.resolve(import.meta.dirname, '..');
const read = p => readFileSync(path.join(root,p),'utf8');
test('authenticated event IDs and five-minute recovery both publish without a web build', () => {
  assert.match(read('.github/workflows/auto-sync.yml'), /repository_dispatch:[\s\S]*?youtube-push/);
  assert.match(read('.github/workflows/auto-sync.yml'), /cron: "\*\/5 \* \* \* \*"/);
  // Collectors hand the archive to the single writer; the feed is published
  // from the committed archive, not from a main that may not contain it yet.
  assert.match(read('.github/workflows/auto-sync.yml'), /websub_ingest\.sh[\s\S]*upload-artifact/);
  assert.match(read('minute-sync.sh'), /archive_ops\.py capture/);
  assert.doesNotMatch(read('minute-sync.sh'), /push origin HEAD:main/);
  assert.match(read('.github/workflows/archive-publish.yml'), /archive_publish\.py push[\s\S]*publish_content_feed\.sh/);
  assert.match(read('scripts/publish_content_feed.sh'), /refs\/heads\/main/);
  assert.match(read('scripts/publish_content_feed.sh'), /git commit-tree[\s\S]*git push origin/);
  assert.doesNotMatch(read('scripts/publish_content_feed.sh'), /git push[^\n]*--force/);
  assert.doesNotMatch(read('.github/workflows/auto-sync.yml').split('watch:')[0], /pip install yt-dlp/);
  assert.match(read('app/live-content.ts'), /CONTENT_CHECK_MS = 15_000/);
  assert.match(read('.github/workflows/auto-sync.yml'), /github.event_name == 'repository_dispatch' && vars.IKAHIVE_WEBSUB_FAST != 'false'/);
  assert.match(read('.github/workflows/auto-sync.yml'), /github.event_name != 'repository_dispatch' \|\| vars.IKAHIVE_WEBSUB_FAST == 'false'/);
});
test('same validated source generates coherent beta and production pairs with the missing Short', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(),'qa68-feed-'));
  try {
    const sourceCommit = 'a'.repeat(40);
    const pairs = ['production','beta'].map(channel => {
      const dir = path.join(temp,channel); const {snapshot} = write(root,dir,{channel,sourceCommit});
      const version = JSON.parse(readFileSync(path.join(dir,'app-version.json'),'utf8'));
      for (const key of ['version','contentHash','channel','sourceCommit','generated_at']) assert.equal(version[key],snapshot[key]);
      assert.equal(snapshot.files.contents.find(row=>row.video_id==='Ax9e4D-BMUM')?.member,'안유진');
      assert.equal(snapshot.files.contents.find(row=>row.video_id==='Ax9e4D-BMUM')?.shorts,true);
      return snapshot;
    });
    assert.equal(pairs[0].version,pairs[1].version); assert.equal(pairs[0].contentHash,pairs[1].contentHash);
    assert.deepEqual(pairs[0].files,pairs[1].files);
  } finally {rmSync(temp,{recursive:true,force:true});}
});
