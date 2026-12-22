import type { AwardItem, AwardsArchive } from './archive-hub';
import type { Video } from './archive-types';

type Show = AwardsArchive['shows'][number];
const compact = (value: string | null | undefined) => (value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const showAliases: Record<string, string[]> = {
  '뮤직뱅크': ['뮤직뱅크', 'music bank', 'KBS Kpop'],
  '인기가요': ['인기가요', 'inkigayo', 'SBSKPOP'],
  '쇼! 음악중심': ['음악중심', 'music core', 'MBCkpop'],
  '엠카운트다운': ['엠카운트다운', 'mcountdown', 'm countdown', 'M2 Official'],
  '쇼챔피언': ['쇼챔피언', 'show champion', 'ALL THE K-POP'],
  '더 쇼': ['더 쇼', 'the show', 'THE K-POP'],
};
const ceremonyAliases: Record<string, string[]> = {
  AAA: ['AAA', 'Asia Artist Awards', '아시아 아티스트 어워즈'],
  MMA: ['MMA', 'Melon Music Awards', '멜론뮤직어워드'],
  MAMA: ['MAMA', 'Mnet Asian Music Awards'],
  KGMA: ['KGMA', 'Korea Grand Music Awards', '코리아 그랜드 뮤직 어워즈'],
  TMA: ['TMA', 'The Fact Music Awards', '더팩트 뮤직 어워즈'],
  '골든디스크': ['골든디스크', 'Golden Disc Awards', 'GDA'],
  '서울가요대상': ['서울가요대상', 'Seoul Music Awards', 'SMA'],
  'K-월드 드림 어워즈': ['K-월드 드림 어워즈', 'K World Dream Awards', 'KWDA'],
  ASEA: ['ASEA', 'Asia Star Entertainer Awards'],
};
const excluded = /공항|출국|입국|airport|depart(?:ure|ing)?|arrival|teaser|티저|reaction|리액션|인터뷰|interview|챌린지|challenge|behind|비하인드|red\s*carpet|레드카펫|포토월/i;
const mv = /\b(?:mv|m\/v)\b|music video|뮤직비디오|뮤비/i;
const win = /앵콜|encore|1\s*위|no\.?\s*1\b|first\s*win|winner|수상/i;
const acceptance = /수상\s*소감|수상|acceptance|speech|winner|대상|본상|신인상/i;
const stage = /무대|stage|performance|직캠|fancam|full\s*cam|축하/i;

function validDate(y: number, m: number, d: number): string | null {
  if (y < 2021 || y > 2099 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function dates(text: string | null | undefined): string[] {
  const result = new Set<string>();
  const input = text ?? '';
  for (const match of input.matchAll(/(?<!\d)(20\d{2})[.\-\/년\s]+(\d{1,2})[.\-\/월\s]+(\d{1,2})(?!\d)/g)) {
    const date = validDate(+match[1], +match[2], +match[3]);
    if (date) result.add(date);
  }
  for (const match of input.matchAll(/(?<!\d)(20\d{2}|2\d)(\d{2})(\d{2})(?!\d)/g)) {
    const year = +match[1] < 100 ? 2000 + +match[1] : +match[1];
    const date = validDate(year, +match[2], +match[3]);
    if (date) result.add(date);
  }
  return [...result];
}
const hasAlias = (text: string, aliases: string[]) => aliases.some(alias => {
  const normalized = compact(alias);
  return normalized.length > 0 && compact(text).includes(normalized);
});
function sameArtist(video: Video, group: string) {
  if (video.group && compact(video.group) !== compact(group)) return false;
  return video.group === group || (group === 'IVE' ? /(?:^|[^a-z0-9])IVE(?:$|[^a-z0-9])|아이브/i : /KiiiKiii|키키/i).test(video.title);
}
function matchesDate(video: Video, eventDate: string) {
  const target = dates(eventDate)[0];
  if (!target) return false;
  const titleDates = dates(video.title);
  return titleDates.length ? titleDates.includes(target) : dates(video.date).includes(target);
}
function sameSong(title: string, song: string) {
  const words = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const needle = words(song);
  const haystack = ` ${words(title)} `;
  return needle.length > 0 && haystack.includes(` ${needle} `);
}
function showScore(item: Show, video: Video): number {
  const title = video.title ?? '';
  if (!sameArtist(video, item.group) || !matchesDate(video, item.date) || !sameSong(title, item.song)) return 0;
  if (excluded.test(title) || mv.test(title)) return 0;
  const aliases = showAliases[item.program] ?? [item.program];
  const programNamed = hasAlias(title, aliases.slice(0, 2));
  const channelExact = aliases.slice(2).some(alias => compact(alias) === compact(video.channel));
  if (!programNamed && !channelExact) return 0;
  // A title naming another known show is a hard conflict, even if the channel matches.
  for (const [program, other] of Object.entries(showAliases)) {
    if (program !== item.program && hasAlias(title, other.slice(0, 2))) return 0;
  }
  if (win.test(title)) return 3;
  if (stage.test(title) || hasAlias(title, aliases.slice(0, 2))) return 2;
  return 0;
}
function ceremonyScore(item: AwardItem, video: Video): number {
  const title = video.title ?? '';
  if (!sameArtist(video, item.group) || !matchesDate(video, item.date) || excluded.test(title)) return 0;
  if (item.member && video.member !== item.member && !title.includes(item.member)) return 0;
  const individualMembers = /^(가을|안유진|장원영|레이|리즈|이서|이솔|지유|수이|하음|키야)$/;
  if (!item.member && individualMembers.test(video.member ?? '')) return 0;
  if (!hasAlias(title, ceremonyAliases[item.ceremony] ?? [item.ceremony])) return 0;
  if (acceptance.test(title)) return 3;
  if (stage.test(title) && !mv.test(title)) return 2;
  return 0;
}

/** Scope matching to a specific award event. Never use general keyword matching here. */
export function createAwardVideoResolver(videos: Video[]) {
  const byId = new Map(videos.map(video => [video.video_id, video]));
  const byDate = new Map<string, Video[]>();
  for (const video of videos) {
    for (const date of new Set([...dates(video.title), ...dates(video.date)])) {
      const list = byDate.get(date) ?? [];
      list.push(video);
      byDate.set(date, list);
    }
  }
  function resolve<T extends { date: string; video_id: string | null }>(items: T[], score: (item: T, video: Video) => number): Video | null {
    if (!items.length) return null;
    for (const item of items) {
      const direct = item.video_id ? byId.get(item.video_id) : undefined;
      if (direct && score(item, direct) > 0) return direct;
    }
    const candidates = (byDate.get(dates(items[0].date)[0] ?? '') ?? [])
      .map(video => ({ video, score: Math.max(...items.map(item => score(item, video))) }))
      .filter(candidate => candidate.score > 0)
      .sort((a, b) => b.score - a.score);
    // A tied best candidate needs manual curation, not an arbitrary choice.
    return candidates.length && candidates[0].score > (candidates[1]?.score ?? 0) ? candidates[0].video : null;
  }
  return {
    ceremony: (items: AwardItem[]) => resolve(items, ceremonyScore),
    show: (item: Show) => resolve([item], showScore),
  };
}
