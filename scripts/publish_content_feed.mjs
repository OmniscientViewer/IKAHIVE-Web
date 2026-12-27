import { readFileSync } from 'node:fs';
import path from 'node:path';
import { write } from './build_app_snapshot.mjs';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
if (process.argv[2] === '--unchanged') {
  const [, , , dir, beta, prod] = process.argv;
  const same = (old, next) => old.version === next.version && old.contentHash === next.contentHash && old.channel === next.channel;
  process.exit(same(read(beta), read(path.join(dir, 'app-version.json'))) && same(read(prod), read(path.join(dir, 'production/app-version.json'))) ? 0 : 1);
}
const [, , root, dir, sourceCommit] = process.argv;
if (!/^[a-f0-9]{40}$/.test(sourceCommit ?? '')) throw Error('Missing archive commit');
const beta = write(root, dir, { channel:'beta', sourceCommit }).snapshot;
const prod = write(root, path.join(dir, 'production'), { channel:'production', sourceCommit }).snapshot;
if (beta.version !== prod.version || beta.contentHash !== prod.contentHash) throw Error('Channel mismatch');
console.log('Verified channel pair:', beta.version, beta.counts, beta.generated_at);
