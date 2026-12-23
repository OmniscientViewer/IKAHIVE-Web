import type { HubAlbum, MusicArchive, AwardsArchive, MvViews } from "./archive-hub";
import { matchesHaystack } from "./search";
import additions from "../data/pc-music-additions.json" with { type: "json" };

export const MUSIC_TYPES = ["All","Albums","Singles & EPs","OST","Collaborations","Remixes","Appears On"] as const;
export type MusicType = typeof MUSIC_TYPES[number];
export type AwardType = "all" | "ceremony" | "show";
export type PcScope = { group: string; members: string[]; year: string; month: string; query: string };
const membersByGroup: Record<string, string[]> = { IVE: ["안유진","가을","레이","장원영","리즈","이서"], KiiiKiii: ["지유","이솔","수이","하음","키야"] };
export function scopeGroup(group: string) { return group === "KiiiKiii" ? "KiiiKiii" : "IVE"; }
export function scopeMember(scope: PcScope) { return scope.members.find(m => membersByGroup[scopeGroup(scope.group)].includes(m)) ?? null; }
export function matchesDate(date: string | null | undefined, year: string, month = "all") {
  if (year !== "all" && !date?.startsWith(year + "-")) return false;
  if (month !== "all" && date?.slice(5,7) !== month) return false;
  return true;
}
export function hubMatches(fields: (string | null | undefined)[], query: string) {
  return matchesHaystack(fields.filter(Boolean).join(" ").toLowerCase(), query);
}
export function musicTypes(album: HubAlbum): MusicType[] {
  const kind = album.kind.toLowerCase(), text = [kind,album.kind_label,album.participation ?? "",album.metadata?.context,album.metadata?.participation].join(" ").toLowerCase();
  const result: MusicType[] = ["All"];
  if (/studio|정규|^album$/.test(text)) result.push("Albums");
  if (/ep|single|싱글|미니/.test(text)) result.push("Singles & EPs");
  if (/ost|사운드트랙/.test(text)) result.push("OST");
  if (/collab|협업|공동|feat|피처링/.test(text)) result.push("Collaborations");
  if (/remix|리믹스/.test(text)) result.push("Remixes");
  if (/appears on|피처링|참여곡|컴필레이션/.test(text) || album.lane === "collab" || album.metadata?.participation === "collaboration") result.push("Appears On");
  return result;
}
export function scopedAlbums(archive: MusicArchive, scope: PcScope, type: MusicType = "All") {
  const group = scopeGroup(scope.group), member = scopeMember(scope);
  const candidates = archive.albums.flatMap(a => {
    if (member && a.id === "ive-revive") {
      const soloNo = ({"장원영":7,"가을":8,"이서":9,"리즈":10,"레이":11,"안유진":12} as Record<string,number>)[member];
      const solo = a.tracks.filter(t => t.no === soloNo);
      return solo.length ? [{...a, members:[member],lane:"collab" as const,participation:"앨범 수록 솔로곡",tracks:solo}] : [];
    }
    return [a];
  });
  return candidates.filter(a => {
    if (a.group !== group) return false;
    const wholeGroup = membersByGroup[group].every(m => a.members.includes(m));
    return member ? !wholeGroup && a.members.includes(member) : a.lane === "group" || wholeGroup;
  })
    .filter(a => matchesDate(a.released,scope.year,scope.month) && musicTypes(a).includes(type))
    .filter(a => hubMatches([a.title,a.group,a.released,a.kind_label,a.description,a.participation,a.metadata?.credited_artist,a.metadata?.context,a.metadata?.market,...a.members,...a.tracks.map(t => t.title)],scope.query));
}
export function scopedAwards(archive: AwardsArchive, scope: PcScope) {
  const group = scopeGroup(scope.group), member = scopeMember(scope);
  return {
    awards: archive.awards.filter(a => a.group === group && (member ? a.member === member : !a.member) && matchesDate(a.date,scope.year,scope.month) && hubMatches([a.ceremony,a.award,a.work,a.group,a.member,a.date],scope.query)),
    shows: archive.shows.filter(a => a.group === group && !member && matchesDate(a.date,scope.year,scope.month) && hubMatches([a.program,a.song,a.group,a.date],scope.query))
  };
}
export function hubYears(music: MusicArchive, awards: AwardsArchive, section: string, scope: PcScope) {
  const unfiltered = {...scope,year:"all",month:"all",query:""};
  const a = scopedAwards(awards,unfiltered);
  const dates = section === "music" ? scopedAlbums(music,unfiltered).map(a=>a.released) : [...a.awards,...a.shows].map(a=>a.date);
  return [...new Set(dates.filter(d=>/^\d{4}-/.test(d)).map(d=>d.slice(0,4)))].sort().reverse();
}
export function awardYears(archive: AwardsArchive, scope: PcScope, mvViews?: MvViews) {
  const { awards, shows } = scopedAwards(archive, {...scope, year:"all", month:"all", query:""});
  const mvDates = scopeMember(scope) ? [] : (mvViews?.tracks ?? []).filter(t=>t.group===scopeGroup(scope.group)).map(t=>t.released);
  return [...new Set([...awards.map(a=>a.date),...shows.map(a=>a.date),...mvDates].filter(d=>/^\d{4}-/.test(d)).map(d=>d.slice(0,4)))].sort().reverse();
}
export function awardRecordCount(archive: AwardsArchive,scope: PcScope,type: AwardType) {
  const {awards,shows}=scopedAwards(archive,scope);
  return (type === "show" ? 0 : awards.length) + (type === "ceremony" ? 0 : shows.length);
}
export function safePage(value: string, max: number) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= max ? n : null;
}
export function searchLabel(section: string) {
  return ({contents:"콘텐츠 검색",shorts:"쇼츠 검색",youtube:"유튜브 라이브 검색",berriz:"베리즈 라이브 검색",music:"곡·앨범 검색",awards:"차트·수상·M/V 검색"} as Record<string,string>)[section] ?? "검색";
}

// Additive desktop overlay. Main data and automatic collectors are not changed.
export function mergePcMusic(archive: MusicArchive): MusicArchive {
  const albums = archive.albums.map(a => a.id === "kiii-goon" && !a.tracks.some(t => /inst\./i.test(t.title)) ? {
    ...a, tracks: [...a.tracks, {no: a.tracks.length + 1, title: "Go On (Inst.)", title_track: false, lyrics: "", composer: "", arranger: ""}]
  } : a);
  const ids = new Set(albums.map(a => a.id));
  const key = (a: HubAlbum) => [a.group,a.title.trim().toLowerCase(),a.released].join("|");
  const keys = new Set(albums.map(key));
  for (const a of additions as HubAlbum[]) {
    if (ids.has(a.id) || keys.has(key(a))) continue;
    ids.add(a.id); keys.add(key(a)); albums.push(a);
  }
  return {...archive,albums};
}
