import { readFileSync } from 'node:fs';
import { createAwardVideoResolver } from '../app/award-video.ts';

// Read-only: audit the same contents/shorts catalog used by the awards player.
const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const archive = read('data/awards-archive.json');
const catalog = read('catalog.json');
const videos = catalog.filter(item => item.type === 'contents' || item.type === 'shorts').map(item => ({
  ...item,
  video_id: item.video_id ?? item.id,
  date: item.date ?? item.published_at,
  member: item.member ?? (item.members?.length ? item.members.join(', ') : null),
}));
const resolver = createAwardVideoResolver(videos);
const review = [];
const groups = new Map();
for (const item of archive.awards) {
  const key = `${item.group}|${item.member ?? ''}|${item.date}|${item.ceremony}`;
  const items = groups.get(key) ?? [];
  items.push(item);
  groups.set(key, items);
}
function record(wanted, linked, explicitIds) {
  const status = !linked ? 'unverified' : explicitIds.includes(linked.video_id) ? 'retained' : 'resolved';
  review.push({ ...wanted, status, existingIds: explicitIds, videoId: linked?.video_id ?? null,
    videoTitle: linked?.title ?? null, videoChannel: linked?.channel ?? null });
}
for (const items of groups.values()) {
  const item = items[0];
  record({ type: 'ceremony', group: item.group, member: item.member, date: item.date,
    event: item.ceremony, awards: items.map(row => row.award) }, resolver.ceremony(items),
    [...new Set(items.map(row => row.video_id).filter(Boolean))]);
}
for (const item of archive.shows) {
  record({ type: 'show', group: item.group, date: item.date, event: item.program, song: item.song },
    resolver.show(item), item.video_id ? [item.video_id] : []);
}
const summary = {};
for (const group of new Set(review.map(row => row.group))) {
  const rows = review.filter(row => row.group === group);
  summary[group] = {
    events: rows.length,
    retained: rows.filter(row => row.status === 'retained').length,
    resolved: rows.filter(row => row.status === 'resolved').length,
    unverified: rows.filter(row => row.status === 'unverified').length,
  };
}
console.log(JSON.stringify({ summary, ...(process.argv.includes('--summary') ? {} : {
  review: review.filter(row => row.status !== 'retained'),
}) }, null, 2));
