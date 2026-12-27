"use client";

import { useText, useLanguage } from "./language";
import { localKeyword, localTitle } from "./content-locales.mjs";

import { MelonMark, SpotifyMark } from "./PlatformMarks";

import { useEffect, useMemo, useRef, useState } from "react";
import { hubMatches, matchesDate, scopedAlbums, scopedAwards, MUSIC_TYPES, type PcScope, type MusicType, type AwardType } from "./pc-premium";
import { Trend } from "./Trend";
import { usePulse } from "./sync-refresh";
import { rankMvViews, officialMvSeries } from "./mv-chart";
import { audioTracks, representativeMvs, displayMvs, type ChartContext } from "./chart-display";
import type { AwardItem, AwardsArchive, HubAlbum, MusicArchive, MvViewTrack, MvViews } from "./archive-hub";
import type { GroupFilter, SortOrder, Video } from "./archive-types";
import { readStoredText, writeStoredText } from "./browser-storage";

const FALLBACK_COVERS = ["/covers/ive-looks.jpg", "/covers/ive-ive.jpg", "/covers/kiii-uncut.jpg"];
const FALLBACK_COVER = FALLBACK_COVERS[0];
const HUB_MEMBERS = {
  IVE: ["안유진", "가을", "레이", "장원영", "리즈", "이서"],
  KiiiKiii: ["지유", "이솔", "수이", "하음", "키야"],
} as const;

type HubGroup = "IVE" | "KiiiKiii";

function resolveHubGroup(group: GroupFilter): HubGroup {
  return group === "KiiiKiii" ? "KiiiKiii" : "IVE";
}

function resolveHubMember(group: HubGroup, members: string[]) {
  return members.find((name) => (HUB_MEMBERS[group] as readonly string[]).includes(name)) ?? null;
}

function isOfficialMvForTrack(video: Video, trackTitle: string) {
  const title = video.title ?? "";
  const needle = trackTitle.trim().toLowerCase();
  if (!needle || !title.toLowerCase().includes(needle)) return false;
  if (/teaser|performance|behind|film|reaction|직캠|fancam|face\s*cam/i.test(title)) return false;
  const category = "category" in video && typeof video.category === "string" ? video.category.toLowerCase() : "";
  return category === "mv" || category === "music video" || /\b(mv|m\/v)\b|music video|뮤직비디오|뮤비/i.test(title);
}

function trackHoverTitle(videos: Video[], trackTitle: string) {
  return videos.some((video) => isOfficialMvForTrack(video, trackTitle)) ? "Official MV" : "Official Audio";
}

type WinVideoTooltipSource = {
  title?: string | null;
  channel?: string | null;
  description?: string | null;
  song?: string;
  source?: string;
};

const WIN_ENCORE_PATTERN = /앵콜|encore|1위\s*앵콜|winner|수상/i;
const WIN_FANCAM_PATTERN = /직캠|fancam|facecam|풀캠|full\s*cam/i;
const WIN_MV_PATTERN = /\b(?:mv|m\/v)\b|music video|official video|뮤비/i;
const WIN_MV_EXCLUDE_PATTERN = /teaser|behind/i;

function dateStamp(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length >= 8) return Number(digits.slice(0, 8));
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function compareHubDates(left: string, right: string, sort: SortOrder) {
  const delta = dateStamp(left) - dateStamp(right);
  return sort === "oldest" ? delta : -delta;
}

function ceremonyAwardLabel(item: { year: number; ceremony: string; award: string; work: string; group: string; member: string | null }) {
  const artist = item.member ?? item.group;
  const work = (item.work ?? "").trim();
  const song = work && work !== artist && work !== item.group ? ` (${work})` : "";
  return `[${item.ceremony}] ${item.award}${song}`;
}

function ceremonyAwardPart(item: { award: string; work: string; group: string; member: string | null }) {
  const artist = item.member ?? item.group;
  const work = (item.work ?? "").trim();
  const song = work && work !== artist && work !== item.group ? ` (${work})` : "";
  return `${item.award}${song}`;
}

function groupedCeremonyLabel(items: AwardItem[]) {
  if (items.length <= 1) return ceremonyAwardLabel(items[0]);
  return `[${items[0].ceremony}] ${items.length}관왕 - ${items.map(ceremonyAwardPart).join(" · ")}`;
}

function groupCeremonyAwards(items: AwardItem[]) {
  const groups: AwardItem[][] = [];
  const indexByKey = new Map<string, number>();
  for (const item of items) {
    const key = `${item.date}|${item.ceremony}|${item.group}|${item.member ?? ""}`;
    const existing = indexByKey.get(key);
    if (existing == null) {
      indexByKey.set(key, groups.length);
      groups.push([item]);
    } else {
      groups[existing].push(item);
    }
  }
  return groups;
}

function awardYear(date: string) {
  return date.replace(/\D/g, "").slice(0, 4);
}

function musicShowWinLabel(program: string, song: string) {
  return `[${program}] 1위 - ${song}`;
}

const MUSIC_SHOW_SOURCE: Record<string, string> = {
  뮤직뱅크: "KBS Kpop",
  인기가요: "SBSKPOP X INKIGAYO",
  "쇼! 음악중심": "MBCkpop",
  엠카운트다운: "M2 Official",
  쇼챔피언: "ALL THE K-POP",
  "더 쇼": "THE K-POP",
};

function musicShowSource(program: string, fallback: string) {
  return MUSIC_SHOW_SOURCE[program] ?? fallback;
}

function awardGradeLabel(grade: string) {
  if (grade === "Daesang") return "대상";
  if (grade === "Bonsang") return "본상";
  if (grade === "Rookie") return "신인상";
  return grade;
}

function groupedAwardGradeLabel(items: AwardItem[]) {
  if (items.some((item) => item.grade === "Daesang")) return "대상";
  if (items.some((item) => item.grade === "Bonsang")) return "본상";
  return awardGradeLabel(items[0]?.grade ?? "");
}

export function getWinVideoTypeTooltip(item: WinVideoTooltipSource) {
  const title = item.title ?? item.song ?? "";
  const channel = item.channel ?? item.source ?? "";
  const description = item.description ?? "";
  const haystack = `${title}\n${description}\n${channel}`;
  if (WIN_ENCORE_PATTERN.test(haystack)) return "1위 앵콜 무대";
  if (WIN_FANCAM_PATTERN.test(haystack)) return "무대 직캠";
  if (WIN_MV_PATTERN.test(haystack) && !WIN_MV_EXCLUDE_PATTERN.test(haystack)) return "Official MV";
  return "음방 본방송 무대";
}

type AwardVideoTooltipSource = {
  title?: string | null;
  description?: string | null;
  channel?: string | null;
  ceremony?: string;
  award?: string;
  work?: string;
  source?: string;
};

const AWARD_ACCEPTANCE_PATTERN = /수상|소감|대상|본상|신인상|acceptance|speech/i;
const AWARD_RED_CARPET_PATTERN = /레드카펫|red\s*carpet|포토월/i;
const AWARD_FANCAM_BEHIND_PATTERN = /직캠|fancam|비하인드|behind|ive\s*on/i;

export function getAwardVideoTypeTooltip(item: AwardVideoTooltipSource) {
  const title = item.title ?? `${item.ceremony ?? ""} ${item.award ?? ""} ${item.work ?? ""}`;
  const description = item.description ?? "";
  const channel = item.channel ?? item.source ?? "";
  const haystack = `${title}\n${description}\n${channel}`;
  if (AWARD_ACCEPTANCE_PATTERN.test(haystack)) return "시상식 수상 소감";
  if (AWARD_RED_CARPET_PATTERN.test(haystack)) return "시상식 레드카펫";
  if (AWARD_FANCAM_BEHIND_PATTERN.test(haystack)) return "시상식 직캠 · 비하인드";
  return "시상식 축하 무대";
}

function matchVideo(videos: Video[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const parts = needle.split(/\s+/).filter(Boolean);
  const ranked = videos
    .map((video) => {
      const title = video.title.toLowerCase();
      const hit = title.includes(needle) || parts.every((part) => title.includes(part));
      if (!hit) return null;
      const category = "category" in video && typeof video.category === "string" ? video.category.toLowerCase() : "";
      let score = title.includes(needle) ? 6 : 3;
      if (category === "mv" || category === "stage") score += 3;
      if (/\bmv\b|official|stage|음악방송|직캠|encore|수상/.test(title)) score += 2;
      return { video, score };
    })
    .filter((item): item is { video: Video; score: number } => item !== null)
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.video ?? null;
}

function formatViews(value: number) {
  return value.toLocaleString("ko-KR");
}

function formatSigned(value: number) {
  const abs = formatViews(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return "0";
}

function formatPercent(delta: number, previous: number) {
  if (!previous) return "0.00%";
  const pct = (delta / previous) * 100;
  const abs = Math.abs(pct).toFixed(2);
  if (pct > 0) return `+${abs}%`;
  if (pct < 0) return `-${abs}%`;
  return "0.00%";
}

function coverForTrack(archive: MusicArchive, track: MvViewTrack) {
  const album =
    archive.albums.find((item) => item.group === track.group && item.title === track.album) ??
    archive.albums.find((item) => item.group === track.group && item.tracks.some((row) => row.title === track.title));
  return album?.cover || FALLBACK_COVER;
}

function sparkPoints(track: MvViewTrack) {
  const history = (track.history && track.history.length > 1 ? track.history : [track.previous_view_count, track.view_count]).filter(
    (value) => Number.isFinite(value),
  );
  if (history.length < 2) return "0,12 40,12";
  const min = Math.min(...history);
  const max = Math.max(...history);
  const span = Math.max(1, max - min);
  return history
    .map((value, index) => {
      const x = (index / (history.length - 1)) * 40;
      const y = 14 - ((value - min) / span) * 12;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function nextCover(failed: string, fallback: string) {
  const chain = [fallback, ...FALLBACK_COVERS].filter((item, index, list) => item && list.indexOf(item) === index);
  return chain.find((item) => item !== failed) ?? FALLBACK_COVER;
}

function PcMusicCover({src,alt,className=""}: {src:string;alt:string;className?:string}) {
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[src]);
  if (!src || failed) return <div className={`pc-music-cover-placeholder ${className}`} role="img" aria-label={alt ? `${alt} 커버 미확인` : "커버 미확인"}>♫</div>;
  return <img src={src} alt={alt} className={className} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>;
}

function HubImg({ src, fallback, alt, className }: { src: string; fallback: string; alt: string; className?: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [current, setCurrent] = useState(src || fallback || FALLBACK_COVER);
  useEffect(() => {
    setCurrent(src || fallback || FALLBACK_COVER);
  }, [src, fallback]);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onError = () => {
      setCurrent((prev) => nextCover(prev, fallback || FALLBACK_COVER));
    };
    node.addEventListener("error", onError);
    return () => node.removeEventListener("error", onError);
  }, [fallback, current]);
  return (
    <img
      ref={ref}
      src={current || fallback || FALLBACK_COVER}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => setCurrent((prev) => nextCover(prev, fallback || FALLBACK_COVER))}
    />
  );
}

function YoutubePlayMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#FF0000"
        d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.5 31.5 0 0 0 0 12a31.5 31.5 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.5 31.5 0 0 0 24 12a31.5 31.5 0 0 0-.5-5.8z"
      />
      <path fill="#ffffff" d="M9.75 15.5v-7l6.5 3.5-6.5 3.5z" />
    </svg>
  );
}

function DiscMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}

function AwardMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 4.5h8v3.2a4 4 0 0 1-8 0V4.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 6.2H5.6A2.4 2.4 0 0 0 8 9.4M16 6.2h2.4A2.4 2.4 0 0 1 16 9.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 11.7v3.1M9.2 19.5h5.6M10.2 16.8h3.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function VideoMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.4" y="6" width="17.2" height="12" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M10.2 9.4v5.2l4.6-2.6-4.6-2.6Z" fill="currentColor" />
    </svg>
  );
}

export function ArchiveSectionHead({
  tone,
  title,
  meta,
}: {
  tone: "music" | "award" | "video";
  title: string;
  meta?: string;
}) {
  const icon = tone === "music" ? <DiscMark /> : tone === "award" ? <AwardMark /> : <VideoMark />;
  return (
    <div className={`hub-card-head is-${tone}`}>
      <div className="hub-card-title">
        <span className="hub-sig-bar" aria-hidden="true" />
        <span className="hub-sig-icon">{icon}</span>
        <h2>{title}</h2>
      </div>
      {meta ? <p>{meta}</p> : null}
    </div>
  );
}

function PlatformIconLinks({ query }: { query: string }) {
  const q = encodeURIComponent(query);
  return (
    <span className="hub-links">
      <a
        className="hub-brand is-melon"
        href={`https://www.melon.com/search/total/index.htm?q=${q}`}
        target="_blank"
        rel="noreferrer"
        aria-label="Melon"
        title="Melon"
      >
        <MelonMark />
      </a>
      <a
        className="hub-brand is-spotify"
        href={`https://open.spotify.com/search/${q}`}
        target="_blank"
        rel="noreferrer"
        aria-label="Spotify"
        title="Spotify"
      >
        <SpotifyMark />
      </a>
      <a
        className="hub-brand is-youtube"
        href={`https://music.youtube.com/search?q=${q}`}
        target="_blank"
        rel="noreferrer"
        aria-label="YouTube"
        title="YouTube"
      >
        <YoutubePlayMark />
      </a>
    </span>
  );
}

function YoutubePlayButton({
  label,
  title,
  onPlay,
}: {
  label: string;
  title?: string;
  onPlay: () => void;
}) {
  return (
    <button
      type="button"
      className="hub-yt"
      aria-label={label}
      title={title ?? "공식 무대 영상 재생"}
      onClick={(event) => {
        event.stopPropagation();
        onPlay();
      }}
    >
      <YoutubePlayMark />
    </button>
  );
}

function HubScopeBar({
  group,
  member,
  onGroup,
  onMember,
}: {
  group: HubGroup;
  member: string | null;
  onGroup: (group: HubGroup) => void;
  onMember: (member: string | null) => void;
}) {
  const ui = useText();
  return (
    <div className="hub-scope">
      <div className="hub-scope-groups" role="tablist" aria-label={ui("그룹 전용 메뉴")}>
        {(["IVE", "KiiiKiii"] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={group === name}
            data-group={name}
            className={group === name ? "is-active" : ""}
            onClick={() => onGroup(name)}
          >
            {ui(name)}
          </button>
        ))}
      </div>
      <div className="hub-member-tabs" role="tablist" aria-label={`${group} ${ui("멤버 메뉴")}`}>
        <button type="button" className={!member ? "is-active" : ""} onClick={() => onMember(null)}>
          {ui("전체")}
        </button>
        {HUB_MEMBERS[group].map((name) => (
          <button key={name} type="button" className={member === name ? "is-active" : ""} onClick={() => onMember(name)}>
            {ui(name)}
          </button>
        ))}
      </div>
    </div>
  );
}

function DeltaMeta({ track }: { track: MvViewTrack }) {
  const tone = track.delta > 0 ? "is-up" : track.delta < 0 ? "is-down" : "is-flat";
  const label =
    track.delta === 0
      ? "보합"
      : `${track.delta > 0 ? "▲" : "▼"} ${formatSigned(track.delta)} / ${formatPercent(track.delta, track.previous_view_count)}`;
  return (
    <em className={`hub-delta ${tone}`}>
      <span>{label}</span>
      <svg className="hub-spark" viewBox="0 0 40 16" aria-hidden="true">
        <polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={sparkPoints(track)} />
      </svg>
    </em>
  );
}

function AlbumLinks({ album }: { album: HubAlbum }) {
  return <PlatformIconLinks query={`${album.group} ${album.title}`} />;
}

function TrackLinks({ album, title }: { album: HubAlbum; title: string }) {
  return <PlatformIconLinks query={`${album.group} ${title}`} />;
}

function albumForTrack(archive: MusicArchive, track: MvViewTrack) {
  return (
    archive.albums.find((item) => item.group === track.group && item.title === track.album) ??
    archive.albums.find((item) => item.group === track.group && item.tracks.some((row) => row.title === track.title || row.title.startsWith(track.title))) ??
    null
  );
}

function TrackCredits({ track }: { track: { lyrics: string; composer: string; arranger: string } }) {
  return (
    <span className="hub-track-credits">
      <span>작사 {track.lyrics}</span>
      <span>작곡 {track.composer}</span>
      <span>편곡 {track.arranger}</span>
    </span>
  );
}

export function MusicArchiveView({
  archive,
  views,
  videos,
  group,
  members,
  query,
  sort,
  onPlay,
  onGroup,
  onMember,
  onSort,
  pcScope, pcMusicType = "All", onPcMusicType,
}: {
  archive: MusicArchive;
  views: MvViews;
  videos: Video[];
  group: GroupFilter;
  members: string[];
  query: string;
  sort: SortOrder;
  onPlay: (video: Video) => void;
  onGroup: (group: HubGroup) => void;
  onMember: (member: string | null) => void;
  onSort: (sort: SortOrder) => void;
  pcScope?: PcScope; pcMusicType?: MusicType; onPcMusicType?: (value: MusicType) => void;
}) {
  const [albumId, setAlbumId] = useState<string | null>(null);
  const hubGroup = resolveHubGroup(group);
  const hubMember = resolveHubMember(hubGroup, members);
  const scopeKey = `${hubGroup}:${hubMember ?? ""}`;
  const scopeRef = useRef(scopeKey);
  useEffect(() => {
    const saved = readStoredText("sessionStorage", "ikahive-music-album");
    if (saved.ok && saved.value) setAlbumId(saved.value);
  }, []);
  useEffect(() => {
    writeStoredText("sessionStorage", "ikahive-music-album", albumId);
  }, [albumId]);
  useEffect(() => {
    if (scopeRef.current === scopeKey) return;
    scopeRef.current = scopeKey;
    setAlbumId(null);
  }, [scopeKey]);

  const needle = query.trim().toLowerCase();
  const albums = useMemo(() => {
    if (pcScope) return scopedAlbums(archive,pcScope,pcMusicType).sort((a,b)=>compareHubDates(a.released,b.released,sort)||a.title.localeCompare(b.title));
    return [...archive.albums]
      .filter((album) => album.group === hubGroup)
      .filter((album) => (hubMember ? album.lane === "collab" && album.members.includes(hubMember) : album.lane === "group"))
      .filter((album) => {
        if (!needle) return true;
        return [album.group, album.title, album.description, ...album.members, ...album.tracks.map((track) => track.title)]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => compareHubDates(a.released, b.released, sort) || a.title.localeCompare(b.title));
  }, [archive, hubGroup, hubMember, needle, sort, pcScope, pcMusicType]);

  const {series} = usePulse();
  const board = useMemo(() => {
    return views.tracks.map(track=>{
        const data=series.find(x=>x.source==="mv" && x.group===track.group && x.title===track.title);
        if(!data || data.points.length<1 || data.points[data.points.length-1][0]<=Date.parse(views.updated_at)) return track;
        const history=data.points.slice(-12).map(p=>p[1]);
        const value=history[history.length-1], previous=history[history.length-2]??track.view_count;
        return {...track,view_count:value,previous_view_count:previous,delta:value-previous,history};
      })
      .filter((track) => track.group === hubGroup)
      .filter((track) => pcScope ? matchesDate(track.released,pcScope.year,pcScope.month) && hubMatches([track.group,track.title,track.album,track.released],needle) : !needle || `${track.group} ${track.title} ${track.album}`.toLowerCase().includes(needle))
      .sort((a, b) => compareHubDates(a.released, b.released, sort) || a.title.localeCompare(b.title));
  }, [views.tracks, views.updated_at, series, hubGroup, needle, sort, pcScope]);

  const selected = (pcScope ? albums : archive.albums).find((album) => album.id === albumId && album.group === hubGroup) ?? (pcScope && !hubMember ? archive.albums.find(a=>a.id===albumId && a.group===hubGroup) : null) ?? null;
  const playQuery = (title: string, videoId?: string | null) => {
    const video = (videoId ? videos.find((item) => item.video_id === videoId) : null) ?? matchVideo(videos, title);
    if (video) onPlay(video);
  };

  const openAlbum = (id: string) => {
    setAlbumId(id);
    window.scrollTo({ top: 0 });
  };

  if (selected) {
    return (
      <div className="hub-stack hub-album-detail">
        <HubScopeBar group={hubGroup} member={hubMember} onGroup={onGroup} onMember={onMember} />
        <button type="button" className="hub-back" onClick={() => setAlbumId(null)}>
          ← 앨범 목록으로
        </button>
        <section className="hub-card hub-album-hero is-music">
          {pcScope ? <PcMusicCover src={selected.cover} alt={selected.title}/> : <HubImg src={selected.cover} fallback={FALLBACK_COVER} alt={selected.title} />}
          <div>
            <p className="hub-kicker">
              {selected.group} · {selected.kind_label} · {selected.released.replaceAll("-", ".")}
            </p>
            <h2>{selected.title}</h2>
            <p>{selected.description}</p>
            <dl className="hub-meta">
              <div>
                <dt>발매일</dt>
                <dd>{selected.released.replaceAll("-", ".")}</dd>
              </div>
              <div>
                <dt>유형</dt>
                <dd>{selected.kind_label}</dd>
              </div>
              {selected.participation ? (
                <div>
                  <dt>참여 내용</dt>
                  <dd>{selected.participation}</dd>
                </div>
              ) : null}
              <div>
                <dt>장르</dt>
                <dd>{selected.genre}</dd>
              </div>
              <div>
                <dt>기획사</dt>
                <dd>{selected.agency}</dd>
              </div>
              <div>
                <dt>유통사</dt>
                <dd>{selected.distributor}</dd>
              </div>
              {selected.sales ? (
                <div>
                  <dt>판매량</dt>
                  <dd>{selected.sales}</dd>
                </div>
              ) : null}
              {selected.certification ? (
                <div>
                  <dt>써클차트</dt>
                  <dd>{selected.certification}</dd>
                </div>
              ) : null}
            </dl>
            <AlbumLinks album={selected} />
            {pcScope && selected.metadata && <div className="mt-3 space-y-2 text-xs text-slate-300">
              <p>{selected.metadata.credited_artist} · {selected.metadata.market} · {selected.metadata.context}</p>
              <p>발매 정보 확인 · 커버 및 미기재 크레딧 추가 검증 필요</p>
              {selected.metadata.source_urls.map((url,i)=><a className="mr-3 underline" key={url} href={url} target="_blank" rel="noreferrer">발매 출처 {i+1}</a>)}
            </div>}
          </div>
        </section>
        <section className="hub-card">
          <ArchiveSectionHead tone="music" title="TRACKLIST" />
          <ol className="hub-tracklist">
            {selected.tracks.map((track) => {
              const hoverTitle = trackHoverTitle(videos, track.title);
              return (
              <li key={`${selected.id}-${track.no}`} title={hoverTitle}>
                <div className="hub-track-row" title={hoverTitle}>
                  <button type="button" title={hoverTitle} disabled={!!(pcScope && selected.metadata && !videos.some(v=>v.group===selected.group && isOfficialMvForTrack(v,track.title)))} onClick={() => playQuery(track.title)}>
                    <span className="hub-track-no">{track.no}</span>
                    {pcScope ? <PcMusicCover src={selected.cover} alt="" className="hub-track-cover"/> : <HubImg src={selected.cover} fallback={FALLBACK_COVER} alt="" className="hub-track-cover" />}
                    <span className="hub-track-copy">
                      <span className="hub-track-title">
                        {track.title}
                        {track.title_track ? <em>TITLE</em> : null}
                      </span>
                      <TrackCredits track={pcScope ? {...track,lyrics:track.lyrics||"미확인",composer:track.composer||"미확인",arranger:track.arranger||"미확인"} : track} />
                    </span>
                  </button>
                  <TrackLinks album={selected} title={track.title} />
                </div>
              </li>
              );
            })}
          </ol>
        </section>
      </div>
    );
  }

  return (
    <div className="hub-stack">
      <HubScopeBar group={hubGroup} member={hubMember} onGroup={onGroup} onMember={onMember} />
      {!hubMember && <Trend key={hubGroup} group={hubGroup} music />}
      {!hubMember ? (
        <section className="hub-card">
          <ArchiveSectionHead
            tone="music"
            title={`${hubGroup} 공식 M/V 누적 · 증감 지표`}
            meta={views.updated_at ? `기본 자료 ${views.updated_at.replace("T", " ").slice(0, 16)}` : "조회수 준비 중"}
          />
          <div className="hub-mv-table" role="table" aria-label={`${hubGroup} 공식 M/V 누적 · 증감 지표`}>
            <div className="hub-mv-head" role="row">
              <span>곡</span>
              <span>앨범</span>
              <span>발매일</span>
              <span>조회수</span>
              <span>증감</span>
            </div>
            {board.map((track) => {
              const album = albumForTrack(archive, track);
              const openTrackAlbum = () => {
                if (album) openAlbum(album.id);
              };
              return (
              <div key={track.id} className="hub-mv-row">
                <span className="hub-mv-song">
                  <button type="button" className="hub-mv-cover-btn" title="앨범 상세 정보 보기" aria-label={`${track.title} 앨범 상세 정보 보기`} onClick={openTrackAlbum}>
                    {pcScope ? <PcMusicCover src={album?.cover ?? ""} alt="" className="hub-mv-cover"/> : <HubImg src={coverForTrack(archive, track)} fallback={FALLBACK_COVER} alt="" className="hub-mv-cover" />}
                  </button>
                  <button type="button" className="hub-mv-title" title="앨범 상세 정보 보기" onClick={openTrackAlbum}>
                    {track.title}
                  </button>
                  <button
                    type="button"
                    className="hub-mv-play"
                    aria-label={`${track.title} 공식 M/V 재생`}
                    title="공식 M/V 재생"
                    onClick={() => playQuery(track.query, track.video_id)}
                  >
                    <YoutubePlayMark />
                  </button>
                </span>
                <button type="button" className="hub-mv-album" title="앨범 상세 정보 보기" onClick={openTrackAlbum}>
                  {track.album}
                </button>
                <span>{track.released.replaceAll("-", ".")}</span>
                <span>{formatViews(track.view_count)}</span>
                <DeltaMeta track={track} />
              </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="hub-card">
        <ArchiveSectionHead
          tone="music"
          title={hubMember ? `${hubMember} 참여곡` : `${hubGroup} 앨범`}
          meta={hubMember ? "OST · 솔로 · 피처링" : "공식 음반"}
        />
        <div className="hub-member-tabs">
          <button type="button" className={sort === "newest" ? "is-active" : ""} onClick={() => onSort("newest")}>
            최신순 ↓
          </button>
          <button type="button" className={sort === "oldest" ? "is-active" : ""} onClick={() => onSort("oldest")}>
            발매일순 ↑
          </button>
        </div>
        {pcScope && <div className="hub-member-tabs" role="group" aria-label="음악 분류">{MUSIC_TYPES.map(type => <button key={type} type="button" aria-pressed={pcMusicType===type} className={pcMusicType===type?"is-active":""} onClick={()=>{onPcMusicType?.(type);setAlbumId(null)}}>{type}</button>)}</div>}
        {pcScope && albums.length===0 && <p role="status">해당 조건에 맞는 음반이 없습니다.</p>}
        <div className="hub-album-grid">
          {albums.map((album) => (
            <button key={album.id} type="button" className="hub-album-card" onClick={() => openAlbum(album.id)}>
              {pcScope ? <PcMusicCover src={album.cover} alt={album.title}/> : <HubImg src={album.cover} fallback={FALLBACK_COVER} alt={album.title} />}
              <strong>{album.title}</strong>
              <span>
                {album.group} · {album.kind_label}
              </span>
              {album.participation ? <span>참여 내용: {album.participation}</span> : null}
              <span className="hub-album-date">{album.released.replaceAll("-", ".")}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function OfficialMvChart({
  views, group, context, videos, query, pcScope, onPlay,
}: {
  views: MvViews; group: HubGroup; context: ChartContext; videos: Video[]; query: string;
  pcScope?: PcScope; onPlay: (video: Video) => void;
}) {
  const { series } = usePulse();
  const ranked = useMemo(() => rankMvViews(views, series, group), [views, series, group]);
  const representatives = representativeMvs(ranked, audioTracks(context, series, group, "melon"));
  const board = representatives.filter(({ track }) =>
    (!pcScope || matchesDate(track.released, pcScope.year, pcScope.month)) &&
    hubMatches([track.group, track.title, track.album, track.released], query)
  );
  const chartSeries = officialMvSeries(views, board, series);
  const mvRows = displayMvs(board, chartSeries, context.art);
  const videoById = useMemo(() => new Map(videos.map(video => [video.video_id, video])), [videos]);
  return <Trend key={group} group={group} music mvRows={mvRows} renderPlay={row=>{
    if(!row.videoId)return null;
    const video=videoById.get(row.videoId),label=row.title+" 공식 M/V 재생";
    return video?<button type="button" className="hub-mv-play" onClick={()=>onPlay(video)} aria-label={label} title={label}><YoutubePlayMark/></button>:
      <a className="hub-mv-play" href={"https://www.youtube.com/watch?v="+row.videoId} target="_blank" rel="noreferrer" aria-label={label} title={label}><YoutubePlayMark/></a>;
  }}/>;
}

export function AwardsArchiveView({
  archive,
  mvViews,
  chartContext,
  videos,
  group,
  members,
  query,
  sort,
  onPlay,
  onGroup,
  onMember,
  pcScope, pcAwardType, onPcAwardType,
}: {
  archive: AwardsArchive;
  mvViews: MvViews;
  chartContext: ChartContext;
  videos: Video[];
  group: GroupFilter;
  members: string[];
  query: string;
  sort: SortOrder;
  onPlay: (video: Video) => void;
  onGroup: (group: HubGroup) => void;
  onMember: (member: string | null) => void;
  pcScope?: PcScope; pcAwardType?: AwardType; onPcAwardType?: (value: AwardType) => void;
}) {
  const ui = useText();
  const language = useLanguage();
  const needle = query.trim().toLowerCase();
  const hubGroup = resolveHubGroup(group);
  const hubMember = resolveHubMember(hubGroup, members);
  const [localAwardFilter, setAwardFilter] = useState<AwardType>("all");
  const awardFilter = pcScope ? pcAwardType ?? "all" : localAwardFilter;
  const sortMeta = sort === "oldest" ? ui("날짜순") : ui("최신순");
  const awards = useMemo(() => {
    if (pcScope) return scopedAwards(archive,pcScope).awards.sort((a,b)=>compareHubDates(a.date,b.date,sort));
    return [...archive.awards]
      .filter((item) => item.group === hubGroup)
      .filter((item) => (hubMember ? item.member === hubMember : !item.member))
      .filter((item) => !needle || `${item.ceremony} ${item.award} ${item.work} ${item.group} ${item.member ?? ""} ${ceremonyAwardLabel(item)}`.toLowerCase().includes(needle))
      .sort((a, b) => compareHubDates(a.date, b.date, sort) || (sort === "oldest" ? a.year - b.year : b.year - a.year));
  }, [archive, hubGroup, hubMember, needle, sort, pcScope]);
  const shows = useMemo(() => {
    if (pcScope) return scopedAwards(archive,pcScope).shows.sort((a,b)=>compareHubDates(a.date,b.date,sort));
    return [...archive.shows]
      .filter((item) => item.group === hubGroup && !hubMember)
      .filter((item) => !needle || `${item.program} ${item.song} ${item.group} ${musicShowWinLabel(item.program, item.song)}`.toLowerCase().includes(needle))
      .sort((a, b) => compareHubDates(a.date, b.date, sort));
  }, [archive, hubGroup, hubMember, needle, sort, pcScope]);
  const playItem = (queryText: string, videoId?: string | null) => {
    const video = (videoId ? videos.find((item) => item.video_id === videoId) : null) ?? matchVideo(videos, queryText);
    if (video) onPlay(video);
  };
  const ceremonyCount = awards.length;
  const showWinCount = shows.reduce((sum, item) => sum + (item.wins || 0), 0);
  const trophyTotal = ceremonyCount + showWinCount;
  const showCeremonies = awardFilter !== "show";
  const showMusicShows = awardFilter !== "ceremony" && !hubMember;
  const yearGroups = useMemo(() => {
    const years = new Set<string>();
    if (showCeremonies) awards.forEach((item) => years.add(awardYear(item.date)));
    if (showMusicShows) shows.forEach((item) => years.add(awardYear(item.date)));
    return [...years]
      .sort((left, right) => (sort === "oldest" ? Number(left) - Number(right) : Number(right) - Number(left)))
      .map((year) => {
        const yearAwardsAll = awards.filter((item) => awardYear(item.date) === year);
        const yearShowsAll = shows.filter((item) => awardYear(item.date) === year);
        const yearAwards = showCeremonies ? yearAwardsAll : [];
        const yearShows = showMusicShows ? yearShowsAll : [];
        const yearCeremonyCount = yearAwardsAll.length;
        const yearShowCount = yearShowsAll.reduce((sum, item) => sum + (item.wins || 0), 0);
        return {
          year,
          awards: yearAwards,
          awardGroups: groupCeremonyAwards(yearAwards),
          shows: yearShows,
          ceremonyCount: yearCeremonyCount,
          showWinCount: yearShowCount,
          total: yearCeremonyCount + yearShowCount,
        };
      });
  }, [awards, shows, showCeremonies, showMusicShows, sort]);

  return (
    <div className="hub-stack">
      <HubScopeBar group={hubGroup} member={hubMember} onGroup={onGroup} onMember={onMember} />
      {!hubMember && <Trend key={hubGroup} group={hubGroup} context={chartContext} representativeViews={mvViews} />}
      {!hubMember && <OfficialMvChart views={mvViews} group={hubGroup} context={chartContext} videos={videos} query={query} pcScope={pcScope} onPlay={onPlay} />}
      <section className="hub-card">
        <div className="hub-award-summary">
          <ArchiveSectionHead tone="award" title={ui("역대 수상 기록")} meta={sortMeta} />
          <p className="hub-award-badge">
            {pcScope && (pcScope.year !== "all" || pcScope.month !== "all" || !!pcScope.query.trim()) ? ui("선택 조건") : ui("통산")} {ui("총")} {trophyTotal}{ui("관왕 (시상식")} {ceremonyCount} {ui("· 음방 1위")} {showWinCount})
          </p>
          <div className="hub-award-filters" role="tablist" aria-label={ui("역대 수상 기록 필터")}>
            {(
              [
                ["all", ui("전체")],
                ["ceremony", ui("시상식 수상")],
                ["show", ui("음악방송 1위")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={awardFilter === id}
                className={awardFilter === id ? "is-active" : ""}
                onClick={() => pcScope ? onPcAwardType?.(id) : setAwardFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>
      {yearGroups.map((groupYear) => (
        <section key={groupYear.year} className="hub-card hub-award-year-block">
          <div className="hub-award-year">
            <span>{groupYear.year}{ui("년")}</span>
            <span className="hub-award-stat">{ui("시상식")} {groupYear.ceremonyCount}{ui("관왕")}</span>
            {hubMember ? null : (
              <>
                <span className="hub-award-stat-sep" aria-hidden="true">·</span>
                <span className="hub-award-stat">{ui("음악방송")} {groupYear.showWinCount}{ui("관왕")}</span>
              </>
            )}
          </div>
          {showCeremonies && groupYear.awards.length ? (
            <>
              <p className="hub-award-subtitle">{ui("시상식 수상 기록")}</p>
              <div className="hub-ceremony-list">
                {groupYear.awardGroups.map((items) => {
                  const item = items.find((entry) => entry.video_id) ?? items[0];
                  const video =
                    (item.video_id ? videos.find((entry) => entry.video_id === item.video_id) : null) ??
                    matchVideo(videos, item.query);
                  const hoverTitle = getAwardVideoTypeTooltip({
                    title: video?.title ?? `${item.ceremony} ${item.award} ${item.work}`,
                    description: video?.description ?? "",
                    channel: video?.channel ?? item.source,
                    ceremony: item.ceremony,
                    award: item.award,
                    work: item.work,
                    source: item.source,
                  });
                  return (
                    <article key={`${item.date}-${item.ceremony}-${item.group}-${item.member ?? "group"}`} className="hub-ceremony-card rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5 transition-colors hover:border-white/20">
                      <button type="button" title={ui(hoverTitle)} onClick={() => playItem(item.query, item.video_id)}>
                        <span className="hub-ceremony-meta">
                          <span className="tabular-nums text-xs text-white/50">{item.date.replaceAll("-", ".")}</span>
                          <span className="rounded border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-xs font-semibold text-amber-300">{localKeyword(item.ceremony, language)}</span>
                        </span>
                        <span className="hub-ceremony-awards">
                          {items.map((award) => (
                            <span key={`${award.award}-${award.work}`} className="text-sm font-semibold text-white">
                              {localTitle(ceremonyAwardPart(award), language)}
                            </span>
                          ))}
                        </span>
                      </button>
                      <span className="hub-ceremony-side">
                        {items.length > 1 ? <span className="hub-ceremony-multi">{items.length}{ui("관왕")}</span> : null}
                        <YoutubePlayButton
                          label={`${localKeyword(item.ceremony, language)} ${items.length > 1 ? `${items.length} ${ui("관왕")}` : localKeyword(item.award, language)} ${ui("무대 영상 재생")}`}
                          title={ui(hoverTitle)}
                          onPlay={() => playItem(item.query, item.video_id)}
                        />
                      </span>
                    </article>
                  );
                })}
              </div>
            </>
          ) : null}
          {showMusicShows && groupYear.shows.length ? (
            <>
              <p className={`hub-award-subtitle${groupYear.awards.length ? " is-show-split mt-8 mb-4 border-t border-white/10 pt-6" : ""}`}>{ui("음악방송 1위 기록")}</p>
              <div className="hub-ceremony-list">
                {groupYear.shows.map((item) => {
                  const video =
                    (item.video_id ? videos.find((entry) => entry.video_id === item.video_id) : null) ??
                    matchVideo(videos, item.query);
                  const hoverTitle = getWinVideoTypeTooltip({
                    title: video?.title ?? item.song,
                    channel: video?.channel ?? item.source,
                    description: video?.description ?? "",
                    song: item.song,
                    source: item.source,
                  });
                  return (
                    <article key={`${item.date}-${item.group}-${item.program}-${item.song}`} className="hub-ceremony-card rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5 transition-colors hover:border-white/20">
                      <button type="button" title={ui(hoverTitle)} onClick={() => playItem(item.query, item.video_id)}>
                        <span className="hub-ceremony-meta">
                          <span className="tabular-nums text-xs text-white/50">{item.date.replaceAll("-", ".")}</span>
                          <span className="rounded border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-xs font-semibold text-amber-300">{localKeyword(item.program, language)}</span>
                        </span>
                        <span className="hub-ceremony-awards">
                          <span className="text-sm font-semibold text-white">{ui("1위 -")} {localKeyword(item.song, language)}</span>
                          <span className="text-xs text-white/45">{ui("출처:")} {musicShowSource(item.program, item.source)}</span>
                        </span>
                      </button>
                      <span className="hub-ceremony-side">
                        <YoutubePlayButton
                          label={`${localKeyword(item.program, language)} ${localKeyword(item.song, language)} ${ui("1위 무대 영상 재생")}`}
                          title={ui(hoverTitle)}
                          onPlay={() => playItem(item.query, item.video_id)}
                        />
                      </span>
                    </article>
                  );
                })}
              </div>
            </>
          ) : null}
        </section>
      ))}
    </div>
  );
}
