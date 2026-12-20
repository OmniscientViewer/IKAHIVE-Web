"use client";

import { useEffect, useRef, useState } from "react";
import type { AwardsArchive, ChartEntry, ChartRankings, HubAlbum, MusicArchive, MvViewTrack, MvViews } from "./archive-hub";
import type { GroupFilter, Video } from "./gallery";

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

function MelonMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.1" fill="none" stroke="#00CD3C" strokeWidth="3.1" />
      <circle cx="12" cy="12" r="2.35" fill="#00CD3C" />
    </svg>
  );
}

function SpotifyMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#1ED760" />
      <path
        fill="none"
        stroke="#11131F"
        strokeWidth="1.8"
        strokeLinecap="round"
        d="M6.3 9.15c3.9-1.25 8.45-.85 11.55.85M6.75 12.2c3.25-1.05 7.2-.7 9.95.85M7.25 15.15c2.65-.85 5.8-.55 8.15.75"
      />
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

function PhotoMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="9" cy="10" r="1.5" fill="currentColor" />
      <path d="M5.2 16.2 9.4 12l3 2.6 2.3-2.1 4.1 3.7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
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
  tone: "music" | "photo" | "award" | "video";
  title: string;
  meta?: string;
}) {
  const icon = tone === "music" ? <DiscMark /> : tone === "photo" ? <PhotoMark /> : tone === "award" ? <AwardMark /> : <VideoMark />;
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

function YoutubeOriginLink({ href }: { href: string }) {
  return (
    <a
      className="hub-yt"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="YouTube 원본"
      title="YouTube 원본"
      onClick={(event) => event.stopPropagation()}
    >
      <YoutubePlayMark />
    </a>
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
  return (
    <div className="hub-scope">
      <div className="hub-scope-groups" role="tablist" aria-label="그룹 전용 메뉴">
        {(["IVE", "KiiiKiii"] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={group === name}
            className={group === name ? "is-active" : ""}
            onClick={() => onGroup(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="hub-member-tabs" role="tablist" aria-label={`${group} 멤버 메뉴`}>
        <button type="button" className={!member ? "is-active" : ""} onClick={() => onMember(null)}>
          전체
        </button>
        {HUB_MEMBERS[group].map((name) => (
          <button key={name} type="button" className={member === name ? "is-active" : ""} onClick={() => onMember(name)}>
            {name}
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

function coverForTitle(archive: MusicArchive, group: string, title: string) {
  const album =
    archive.albums.find((item) => item.group === group && item.tracks.some((track) => track.title === title || track.title.startsWith(title))) ??
    archive.albums.find((item) => item.group === group && item.title === title);
  return album?.cover || FALLBACK_COVER;
}

function albumForTrack(archive: MusicArchive, track: MvViewTrack) {
  return (
    archive.albums.find((item) => item.group === track.group && item.title === track.album) ??
    archive.albums.find((item) => item.group === track.group && item.tracks.some((row) => row.title === track.title || row.title.startsWith(track.title))) ??
    null
  );
}

function trackCreditLine(track: { lyrics: string; composer: string; arranger: string }) {
  return [track.lyrics ? `작사 ${track.lyrics}` : "", track.composer ? `작곡 ${track.composer}` : "", track.arranger ? `편곡 ${track.arranger}` : ""]
    .filter(Boolean)
    .join(" · ");
}

function rankSparkPoints(history: number[]) {
  const values = history.filter((value) => Number.isFinite(value) && value > 0);
  if (values.length < 2) return "0,12 40,12";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 40;
      const y = 2 + ((value - min) / span) * 12;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function RankDelta({ entry }: { entry: ChartEntry | null }) {
  if (!entry) return <em className="hub-delta is-flat">차트 밖</em>;
  const tone = entry.change === "up" ? "is-up" : entry.change === "down" ? "is-down" : "is-flat";
  const label =
    entry.change === "new"
      ? "NEW"
      : entry.delta === 0
        ? "보합"
        : `${entry.change === "up" ? "▲" : "▼"} ${entry.delta}`;
  const history = entry.history && entry.history.length > 1 ? entry.history : [entry.previous_rank ?? entry.rank, entry.rank];
  return (
    <em className={`hub-delta ${tone}`}>
      <span>{label}</span>
      <svg className="hub-spark" viewBox="0 0 40 16" aria-hidden="true">
        <polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={rankSparkPoints(history)} />
      </svg>
    </em>
  );
}

const CHART_PLATFORMS = [
  ["melon", "Melon"],
  ["youtube", "YouTube Music"],
  ["flo", "FLO"],
  ["bugs", "Bugs"],
  ["spotify", "Spotify"],
] as const;

type ChartPlatformId = (typeof CHART_PLATFORMS)[number][0];

export function MusicArchiveView({
  archive,
  views,
  charts,
  videos,
  group,
  members,
  query,
  onPlay,
  onGroup,
  onMember,
}: {
  archive: MusicArchive;
  views: MvViews;
  charts: ChartRankings;
  videos: Video[];
  group: GroupFilter;
  members: string[];
  query: string;
  onPlay: (video: Video) => void;
  onGroup: (group: HubGroup) => void;
  onMember: (member: string | null) => void;
}) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const [photoTab, setPhotoTab] = useState<"jacket" | "concept" | "activity">("jacket");
  const [photoMember, setPhotoMember] = useState<string | null>(null);
  const [songPlatform, setSongPlatform] = useState<Record<string, ChartPlatformId>>({});
  const hubGroup = resolveHubGroup(group);
  const hubMember = resolveHubMember(hubGroup, members);
  const scopeKey = `${hubGroup}:${hubMember ?? ""}`;
  const scopeRef = useRef(scopeKey);
  useEffect(() => {
    const saved = window.sessionStorage.getItem("ikahive-music-album");
    if (saved) setAlbumId(saved);
  }, []);
  useEffect(() => {
    if (albumId) window.sessionStorage.setItem("ikahive-music-album", albumId);
    else window.sessionStorage.removeItem("ikahive-music-album");
  }, [albumId]);
  useEffect(() => {
    if (scopeRef.current === scopeKey) return;
    scopeRef.current = scopeKey;
    setAlbumId(null);
  }, [scopeKey]);

  const needle = query.trim().toLowerCase();
  const albums = archive.albums
    .filter((album) => album.group === hubGroup)
    .filter((album) => (hubMember ? album.lane === "collab" && album.members.includes(hubMember) : album.lane === "group"))
    .filter((album) => {
      if (!needle) return true;
      return [album.group, album.title, album.description, ...album.members, ...album.tracks.map((track) => track.title)]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .sort((a, b) => (order === "newest" ? b.released.localeCompare(a.released) : a.released.localeCompare(b.released)) || a.title.localeCompare(b.title));

  const board = views.tracks
    .filter((track) => track.group === hubGroup)
    .filter((track) => !needle || `${track.group} ${track.title} ${track.album}`.toLowerCase().includes(needle))
    .sort((a, b) => b.released.localeCompare(a.released) || a.title.localeCompare(b.title));

  const chartSongs = (() => {
    const songs = new Map<string, { title: string; group: HubGroup; platforms: Partial<Record<ChartPlatformId, ChartEntry>> }>();
    for (const board of charts.charts) {
      const platform = CHART_PLATFORMS.find(([id]) => id === board.id)?.[0];
      if (!platform) continue;
      for (const entry of board.entries) {
        if (entry.group !== hubGroup) continue;
        if (!entry.title || ["▲", "▼", "NEW", "–", "-"].includes(entry.title) || entry.title.includes("KPOP Ranker")) continue;
        if (needle && !`${entry.group} ${entry.title}`.toLowerCase().includes(needle)) continue;
        if (hubMember) {
          const album = archive.albums.find(
            (item) => item.group === hubGroup && item.tracks.some((track) => track.title === entry.title || track.title.startsWith(entry.title)),
          );
          if (!album || !album.members.includes(hubMember)) continue;
        }
        const current = songs.get(entry.title) ?? { title: entry.title, group: hubGroup, platforms: {} };
        current.platforms[platform] = entry;
        songs.set(entry.title, current);
      }
    }
    return [...songs.values()].sort((a, b) => {
      const best = (song: typeof a) => Math.min(...Object.values(song.platforms).map((entry) => entry?.rank ?? 999));
      return best(a) - best(b) || a.title.localeCompare(b.title);
    });
  })();

  const selected = archive.albums.find((album) => album.id === albumId && album.group === hubGroup) ?? null;
  const playQuery = (title: string, videoId?: string | null) => {
    const video = (videoId ? videos.find((item) => item.video_id === videoId) : null) ?? matchVideo(videos, title);
    if (video) onPlay(video);
  };

  const openAlbum = (id: string) => {
    setAlbumId(id);
    setPhotoTab("jacket");
    setPhotoMember(null);
    setLightboxIndex(null);
    window.scrollTo({ top: 0 });
  };

  if (selected) {
    const albumPhotos = archive.photos
      .filter((photo) => photo.album_id === selected.id)
      .filter((photo) => photo.category === photoTab)
      .filter((photo) => !photoMember || photo.member === photoMember || photo.keywords.includes(photoMember))
      .sort((a, b) => b.released.localeCompare(a.released) || a.version.localeCompare(b.version));
    const lightbox = lightboxIndex !== null ? albumPhotos[lightboxIndex] ?? null : null;
    return (
      <div className="hub-stack hub-album-detail">
        <HubScopeBar group={hubGroup} member={hubMember} onGroup={onGroup} onMember={onMember} />
        <button type="button" className="hub-back" onClick={() => setAlbumId(null)}>
          ← 앨범 목록으로
        </button>
        <section className="hub-card hub-album-hero is-music">
          <HubImg src={selected.cover} fallback={FALLBACK_COVER} alt={selected.title} />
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
          </div>
        </section>
        <section className="hub-card">
          <ArchiveSectionHead tone="music" title="수록곡 & 크레딧" />
          <ol className="hub-tracklist">
            {selected.tracks.map((track) => (
              <li key={`${selected.id}-${track.no}`}>
                <div className="hub-track-row">
                  <button type="button" title="공식 M/V 재생" onClick={() => playQuery(track.title)}>
                    <span className="hub-track-no">{track.no}</span>
                    <HubImg src={selected.cover} fallback={FALLBACK_COVER} alt="" className="hub-track-cover" />
                    <span className="hub-track-copy">
                      <span className="hub-track-title">
                        {track.title}
                        {track.title_track ? <em>TITLE</em> : null}
                      </span>
                      <span className="hub-track-credit">{trackCreditLine(track)}</span>
                    </span>
                  </button>
                  <TrackLinks album={selected} title={track.title} />
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className="hub-card">
          <ArchiveSectionHead tone="photo" title="공식 비주얼 아카이브" meta="최신순" />
          <div className="hub-member-tabs" role="tablist" aria-label="사진 분류">
            {(
              [
                ["jacket", "앨범 커버"],
                ["concept", "콘셉트 포토"],
                ["activity", "활동·무대 스틸"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={photoTab === id ? "is-active" : ""} onClick={() => setPhotoTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="hub-member-tabs" role="tablist" aria-label="멤버별 사진">
            <button type="button" className={!photoMember ? "is-active" : ""} onClick={() => setPhotoMember(null)}>
              전체 멤버
            </button>
            {selected.members.map((name) => (
              <button key={name} type="button" className={photoMember === name ? "is-active" : ""} onClick={() => setPhotoMember(name)}>
                {name}
              </button>
            ))}
          </div>
          <div className={`hub-photo-grid is-${photoTab}`}>
            {albumPhotos.map((photo, index) => (
              <button key={photo.id} type="button" className={`hub-photo is-${photo.category}`} onClick={() => setLightboxIndex(index)}>
                <HubImg src={photo.image} fallback={selected.cover} alt={photo.version} />
                <strong>{photo.version}</strong>
                <span className="hub-photo-date">{photo.released.replaceAll("-", ".")}</span>
                <span>{photo.source}</span>
              </button>
            ))}
          </div>
        </section>
        {lightbox ? (
          <div className="hub-lightbox" role="dialog" aria-modal="true">
            <button type="button" className="hub-lightbox-close" onClick={() => setLightboxIndex(null)}>
              ✕
            </button>
            <div className="hub-lightbox-nav">
              <button type="button" onClick={() => setLightboxIndex((lightboxIndex ?? 0) === 0 ? albumPhotos.length - 1 : (lightboxIndex ?? 0) - 1)}>
                ←
              </button>
              <HubImg src={lightbox.image} fallback={selected.cover} alt={lightbox.version} />
              <button
                type="button"
                onClick={() => setLightboxIndex((lightboxIndex ?? 0) === albumPhotos.length - 1 ? 0 : (lightboxIndex ?? 0) + 1)}
              >
                →
              </button>
            </div>
            <p>
              {lightbox.group} · {lightbox.album} · {lightbox.version} · {lightbox.released.replaceAll("-", ".")}
            </p>
            <p>출처 {lightbox.source}</p>
            <p>{lightbox.keywords.join(" · ")}</p>
            {lightbox.video_id ? (
              <button type="button" className="hub-play" onClick={() => playQuery(lightbox.query, lightbox.video_id)}>
                관련 영상 재생
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="hub-stack">
      <HubScopeBar group={hubGroup} member={hubMember} onGroup={onGroup} onMember={onMember} />
      {!hubMember ? (
        <section className="hub-card">
          <ArchiveSectionHead
            tone="music"
            title={`${hubGroup} 공식 M/V 누적 · 증감 지표`}
            meta={views.updated_at ? `업데이트 ${views.updated_at.replace("T", " ").slice(0, 16)}` : "조회수 준비 중"}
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
                    <HubImg src={coverForTrack(archive, track)} fallback={FALLBACK_COVER} alt="" className="hub-mv-cover" />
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
          title={`${hubGroup} 실시간 음원 차트 · 추이`}
          meta={charts.updated_at ? `업데이트 ${charts.updated_at.replace("T", " ").slice(0, 16)}` : "순위 준비 중"}
        />
        <div className="hub-rank-table" role="table" aria-label={`${hubGroup} 실시간 음원 차트 · 추이`}>
          {chartSongs.length ? (
            chartSongs.map((song) => {
              const selectedPlatform =
                songPlatform[song.title] ??
                CHART_PLATFORMS.find(([id]) => song.platforms[id])?.[0] ??
                "melon";
              const entry = song.platforms[selectedPlatform] ?? null;
              const best = Math.min(...Object.values(song.platforms).map((item) => item?.rank ?? 999));
              return (
                <article key={song.title} className="hub-rank-row">
                  <div className="hub-rank-song">
                    <HubImg src={coverForTitle(archive, song.group, song.title)} fallback={FALLBACK_COVER} alt="" className="hub-mv-cover" />
                    <div>
                      <strong>{song.title}</strong>
                      <span>최고 {best}위</span>
                    </div>
                  </div>
                  <div className="hub-rank-platforms" role="tablist" aria-label={`${song.title} 플랫폼`}>
                    {CHART_PLATFORMS.map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={selectedPlatform === id ? "is-active" : ""}
                        onClick={() => setSongPlatform((prev) => ({ ...prev, [song.title]: id }))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="hub-rank-meta">
                    <strong>{entry ? `${entry.rank}위` : "차트 밖"}</strong>
                    <RankDelta entry={entry} />
                  </div>
                </article>
              );
            })
          ) : (
            <p className="hub-empty">현재 차트에 오른 곡이 없습니다.</p>
          )}
        </div>
      </section>

      <section className="hub-card">
        <ArchiveSectionHead
          tone="music"
          title={hubMember ? `${hubMember} 참여곡` : `${hubGroup} 앨범`}
          meta={hubMember ? "OST · 솔로 · 피처링" : "공식 음반"}
        />
        <div className="hub-member-tabs">
          <button type="button" className={order === "newest" ? "is-active" : ""} onClick={() => setOrder("newest")}>
            최신순 ↓
          </button>
          <button type="button" className={order === "oldest" ? "is-active" : ""} onClick={() => setOrder("oldest")}>
            발매일순 ↑
          </button>
        </div>
        <div className="hub-album-grid">
          {albums.map((album) => (
            <button key={album.id} type="button" className="hub-album-card" onClick={() => openAlbum(album.id)}>
              <HubImg src={album.cover} fallback={FALLBACK_COVER} alt={album.title} />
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

export function AwardsArchiveView({
  archive,
  videos,
  group,
  members,
  query,
  onPlay,
  onGroup,
  onMember,
}: {
  archive: AwardsArchive;
  videos: Video[];
  group: GroupFilter;
  members: string[];
  query: string;
  onPlay: (video: Video) => void;
  onGroup: (group: HubGroup) => void;
  onMember: (member: string | null) => void;
}) {
  const needle = query.trim().toLowerCase();
  const hubGroup = resolveHubGroup(group);
  const hubMember = resolveHubMember(hubGroup, members);
  const awards = archive.awards
    .filter((item) => item.group === hubGroup)
    .filter((item) => (hubMember ? item.member === hubMember : !item.member))
    .filter((item) => !needle || `${item.ceremony} ${item.award} ${item.work} ${item.group} ${item.member ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => b.date.localeCompare(a.date) || b.year - a.year);
  const shows = archive.shows
    .filter((item) => item.group === hubGroup && !hubMember)
    .sort((a, b) => b.date.localeCompare(a.date));
  const timeline = archive.timeline
    .filter((item) => item.group === hubGroup)
    .filter((item) => (hubMember ? item.member === hubMember : !item.member))
    .sort((a, b) => b.date.localeCompare(a.date));
  const playItem = (queryText: string, videoId?: string | null) => {
    const video = (videoId ? videos.find((item) => item.video_id === videoId) : null) ?? matchVideo(videos, queryText);
    if (video) onPlay(video);
  };

  return (
    <div className="hub-stack">
      <HubScopeBar group={hubGroup} member={hubMember} onGroup={onGroup} onMember={onMember} />
      <section className="hub-card">
        <ArchiveSectionHead tone="award" title={hubMember ? `${hubMember} 커리어 약력` : `${hubGroup} 커리어 약력`} meta="최신순" />
        <ol className="hub-timeline">
          {timeline.map((item) => (
            <li key={`${item.date}-${item.text}`}>
              <span>{item.date.replaceAll("-", ".")}</span>
              <strong>{item.member ?? item.group}</strong>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </section>
      {!hubMember ? (
        <section className="hub-card">
          <ArchiveSectionHead tone="award" title={`${hubGroup} 음방 1위`} meta="최신순" />
          <div className="hub-award-grid">
            {shows.map((item) => (
              <article key={`${item.group}-${item.song}`} className="hub-award-card">
                <button type="button" onClick={() => playItem(item.query, item.video_id)}>
                  <HubImg src={item.image} fallback={FALLBACK_COVER} alt={item.song} />
                  <div className="hub-award-copy">
                    <strong>{item.song}</strong>
                    <p className="hub-award-meta">
                      <span className="hub-award-date">{item.date.replaceAll("-", ".")}</span>
                      <span className="hub-sep">|</span>
                      <span>
                        {item.group} · {item.wins} wins
                      </span>
                      <span className="hub-sep">|</span>
                      <span>출처: {item.source}</span>
                    </p>
                  </div>
                </button>
                <YoutubeOriginLink href={item.youtube} />
              </article>
            ))}
          </div>
        </section>
      ) : null}
      <section className="hub-card">
        <ArchiveSectionHead tone="award" title={hubMember ? `${hubMember} 개인 수상` : `${hubGroup} 시상식 기록`} meta="최신순" />
        <div className="hub-award-grid">
          {awards.map((item) => (
            <article key={`${item.date}-${item.ceremony}-${item.award}-${item.group}-${item.member ?? "group"}`} className="hub-award-card">
              <button type="button" onClick={() => playItem(item.query, item.video_id)}>
                <HubImg src={item.image} fallback={FALLBACK_COVER} alt={item.ceremony} />
                <div className="hub-award-copy">
                  <p className="hub-award-meta">
                    <em>{item.grade}</em>
                    <span className="hub-sep">|</span>
                    <span className="hub-award-date">{item.date.replaceAll("-", ".")}</span>
                    <span className="hub-sep">|</span>
                    <span>
                      {item.ceremony} · {item.award}
                    </span>
                    <span className="hub-sep">|</span>
                    <span>출처: {item.source}</span>
                  </p>
                  <strong>
                    {item.member ?? item.group} · {item.work}
                  </strong>
                </div>
              </button>
              <YoutubeOriginLink href={item.youtube} />
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
