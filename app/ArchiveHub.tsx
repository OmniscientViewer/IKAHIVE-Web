"use client";

import { useEffect, useRef, useState } from "react";
import type { AwardsArchive, HubAlbum, MusicArchive, MvViews } from "./archive-hub";
import type { GroupFilter, Video } from "./gallery";

const FALLBACK_COVERS = ["/covers/ive-looks.jpg", "/covers/ive-ive.jpg", "/covers/kiii-uncut.jpg"];
const FALLBACK_COVER = FALLBACK_COVERS[0];

function visibleGroup(group: string, selected: GroupFilter) {
  if (group !== "IVE" && group !== "KiiiKiii") return false;
  if (selected === "all") return true;
  return group === selected;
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

function formatDelta(delta: number) {
  if (delta > 0) return `▲ ${formatViews(delta)}`;
  if (delta < 0) return `▼ ${formatViews(Math.abs(delta))}`;
  return "–";
}

function nextCover(failed: string, fallback: string) {
  const chain = [fallback, ...FALLBACK_COVERS].filter((item, index, list) => item && list.indexOf(item) === index);
  return chain.find((item) => item !== failed) ?? FALLBACK_COVER;
}

function HubImg({ src, fallback, alt }: { src: string; fallback: string; alt: string }) {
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
      loading="lazy"
      decoding="async"
      onError={() => setCurrent((prev) => nextCover(prev, fallback || FALLBACK_COVER))}
    />
  );
}

function AlbumLinks({ album }: { album: HubAlbum }) {
  const q = encodeURIComponent(`${album.group} ${album.title}`);
  return (
    <span className="hub-links">
      <a href={`https://www.melon.com/search/total/index.htm?q=${q}`} target="_blank" rel="noreferrer">
        Melon ↗
      </a>
      <a href={`https://open.spotify.com/search/${q}`} target="_blank" rel="noreferrer">
        Spotify ↗
      </a>
      <a href={`https://music.youtube.com/search?q=${q}`} target="_blank" rel="noreferrer">
        YouTube ↗
      </a>
    </span>
  );
}

function TrackLinks({ album, title }: { album: HubAlbum; title: string }) {
  const q = encodeURIComponent(`${album.group} ${title}`);
  return (
    <span className="hub-links">
      <a href={`https://www.melon.com/search/total/index.htm?q=${q}`} target="_blank" rel="noreferrer">
        Melon ↗
      </a>
      <a href={`https://open.spotify.com/search/${q}`} target="_blank" rel="noreferrer">
        Spotify ↗
      </a>
      <a href={`https://www.youtube.com/results?search_query=${q}`} target="_blank" rel="noreferrer">
        YouTube ↗
      </a>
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
  onPlay,
}: {
  archive: MusicArchive;
  views: MvViews;
  videos: Video[];
  group: GroupFilter;
  members: string[];
  query: string;
  onPlay: (video: Video) => void;
}) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [lane, setLane] = useState<"all" | "group" | "collab">("all");
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const [photoTab, setPhotoTab] = useState<"all" | "jacket" | "concept" | "activity">("all");
  const [photoMember, setPhotoMember] = useState<string | null>(null);
  useEffect(() => {
    const saved = window.sessionStorage.getItem("ikahive-music-album");
    if (saved) setAlbumId(saved);
  }, []);
  useEffect(() => {
    if (albumId) window.sessionStorage.setItem("ikahive-music-album", albumId);
    else window.sessionStorage.removeItem("ikahive-music-album");
  }, [albumId]);

  const needle = query.trim().toLowerCase();
  const memberMode = members.length > 0;
  const albums = archive.albums
    .filter((album) => {
      if (!visibleGroup(album.group, group)) return false;
      if (memberMode) {
        if (album.lane !== "collab") return false;
        if (!members.some((name) => album.members.includes(name))) return false;
      } else if (lane === "collab" && album.lane !== "collab") return false;
      else if ((lane === "group" || (lane === "all" && group !== "all")) && album.lane !== "group") return false;
      if (!needle) return true;
      return [album.group, album.title, album.description, ...album.members, ...album.tracks.map((track) => track.title)]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .sort((a, b) => (order === "newest" ? b.released.localeCompare(a.released) : a.released.localeCompare(b.released)) || a.title.localeCompare(b.title));

  const board = views.tracks
    .filter((track) => visibleGroup(track.group, group))
    .filter((track) => !needle || `${track.group} ${track.title} ${track.album}`.toLowerCase().includes(needle))
    .sort((a, b) => b.released.localeCompare(a.released) || a.title.localeCompare(b.title));

  const selected = archive.albums.find((album) => album.id === albumId) ?? null;
  const playQuery = (title: string, videoId?: string | null) => {
    const video = (videoId ? videos.find((item) => item.video_id === videoId) : null) ?? matchVideo(videos, title);
    if (video) onPlay(video);
  };

  const openAlbum = (id: string) => {
    setAlbumId(id);
    setPhotoTab("all");
    setPhotoMember(null);
    setLightboxIndex(null);
    window.scrollTo({ top: 0 });
  };

  if (selected) {
    const albumPhotos = archive.photos
      .filter((photo) => photo.album_id === selected.id)
      .filter((photo) => photoTab === "all" || photo.category === photoTab)
      .filter((photo) => !photoMember || photo.member === photoMember || photo.keywords.includes(photoMember))
      .sort((a, b) => b.released.localeCompare(a.released) || a.version.localeCompare(b.version));
    const lightbox = lightboxIndex !== null ? albumPhotos[lightboxIndex] ?? null : null;
    return (
      <div className="hub-stack">
        <button type="button" className="hub-back" onClick={() => setAlbumId(null)}>
          ← 앨범 목록으로
        </button>
        <section className="hub-card hub-album-hero">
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
          <div className="hub-card-head">
            <h2>DISC 1 전 수록곡</h2>
          </div>
          <ol className="hub-tracklist">
            {selected.tracks.map((track) => (
              <li key={`${selected.id}-${track.no}`}>
                <div className="hub-track-row">
                  <button type="button" onClick={() => playQuery(track.title)}>
                    <HubImg src={selected.cover} fallback={FALLBACK_COVER} alt="" />
                    <span>{track.no}</span>
                    <span>{track.title}</span>
                    {track.title_track ? <em>TITLE</em> : null}
                  </button>
                  <TrackLinks album={selected} title={track.title} />
                </div>
                {track.lyrics || track.composer || track.arranger ? (
                  <p className="hub-credit">
                    {track.lyrics ? `작사 ${track.lyrics}` : ""}
                    {track.composer ? ` · 작곡 ${track.composer}` : ""}
                    {track.arranger ? ` · 편곡 ${track.arranger}` : ""}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
        <section className="hub-card">
          <div className="hub-card-head">
            <h2>4대 공식 사진 아카이브</h2>
            <p>최신순</p>
          </div>
          <div className="hub-member-tabs" role="tablist" aria-label="사진 분류">
            {(
              [
                ["all", "전체"],
                ["jacket", "앨범 커버"],
                ["concept", "콘셉트 포토"],
                ["activity", "활동·비하인드"],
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
          <div className="hub-photo-grid">
            {albumPhotos.map((photo, index) => (
              <button key={photo.id} type="button" className="hub-photo" onClick={() => setLightboxIndex(index)}>
                <HubImg src={photo.image} fallback={selected.cover} alt={photo.version} />
                <strong>{photo.version}</strong>
                <span>
                  {photo.album} · {photo.released.replaceAll("-", ".")}
                </span>
                <span>{photo.source}</span>
                <span>{photo.keywords.join(" · ")}</span>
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
      <section className="hub-card">
        <div className="hub-card-head">
          <h2>최신곡 MV 조회수</h2>
          <p>{views.updated_at ? `업데이트 ${views.updated_at.replace("T", " ").slice(0, 16)}` : "조회수 준비 중"}</p>
        </div>
        <div className="hub-mv-table" role="table" aria-label="최신곡 MV 조회수">
          <div className="hub-mv-head" role="row">
            <span>곡</span>
            <span>앨범</span>
            <span>발매일</span>
            <span>조회수</span>
            <span>증감</span>
          </div>
          {board.map((track) => (
            <button key={track.id} type="button" className="hub-mv-row" onClick={() => playQuery(track.query, track.video_id)}>
              <span>
                {track.group} · {track.title}
              </span>
              <span>{track.album}</span>
              <span>{track.released.replaceAll("-", ".")}</span>
              <span>{formatViews(track.view_count)}</span>
              <em>{formatDelta(track.delta)}</em>
            </button>
          ))}
        </div>
      </section>

      <section className="hub-card">
        <div className="hub-card-head">
          <h2>앨범</h2>
          <p>{memberMode ? "멤버 참여곡" : "공식 음반"}</p>
        </div>
        <div className="hub-member-tabs">
          {(
            [
              ["all", "전체"],
              ["group", "정규/싱글"],
              ["collab", "참여(OST·컬래버)"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" className={lane === id ? "is-active" : ""} onClick={() => setLane(id)}>
              {label}
            </button>
          ))}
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
              <span>{album.released.replaceAll("-", ".")}</span>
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
}: {
  archive: AwardsArchive;
  videos: Video[];
  group: GroupFilter;
  members: string[];
  query: string;
  onPlay: (video: Video) => void;
}) {
  const needle = query.trim().toLowerCase();
  const memberMode = members.length > 0;
  const awards = archive.awards
    .filter((item) => visibleGroup(item.group, group))
    .filter((item) => (memberMode ? Boolean(item.member && members.includes(item.member)) : !item.member))
    .filter((item) => !needle || `${item.ceremony} ${item.award} ${item.work} ${item.group} ${item.member ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => b.date.localeCompare(a.date) || b.year - a.year);
  const shows = archive.shows
    .filter((item) => visibleGroup(item.group, group) && !memberMode)
    .sort((a, b) => b.date.localeCompare(a.date));
  const timeline = archive.timeline
    .filter((item) => visibleGroup(item.group, group))
    .filter((item) => (memberMode ? Boolean(item.member && members.includes(item.member)) : true))
    .sort((a, b) => b.date.localeCompare(a.date));
  const playItem = (queryText: string, videoId?: string | null) => {
    const video = (videoId ? videos.find((item) => item.video_id === videoId) : null) ?? matchVideo(videos, queryText);
    if (video) onPlay(video);
  };

  return (
    <div className="hub-stack">
      <section className="hub-card">
        <div className="hub-card-head">
          <h2>커리어 약력</h2>
          <p>최신순</p>
        </div>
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
      {!memberMode ? (
        <section className="hub-card">
          <div className="hub-card-head">
            <h2>음방 1위</h2>
            <p>최신순</p>
          </div>
          <div className="hub-show-grid">
            {shows.map((item) => (
              <article key={`${item.group}-${item.song}`} className="hub-show">
                <button type="button" onClick={() => playItem(item.query, item.video_id)}>
                  <HubImg src={item.image} fallback={FALLBACK_COVER} alt={item.song} />
                  <strong>{item.song}</strong>
                  <span>
                    {item.group} · {item.wins} wins · {item.date.replaceAll("-", ".")}
                  </span>
                  <span>출처 {item.source}</span>
                </button>
                <a href={item.youtube} target="_blank" rel="noreferrer">
                  YouTube 원본 ↗
                </a>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      <section className="hub-card">
        <div className="hub-card-head">
          <h2>{memberMode ? "개인 수상" : "시상식 기록"}</h2>
          <p>최신순</p>
        </div>
        <div className="hub-award-list">
          {awards.map((item) => (
            <article key={`${item.date}-${item.ceremony}-${item.award}-${item.group}-${item.member ?? "group"}`} className="hub-award">
              <button type="button" onClick={() => playItem(item.query, item.video_id)}>
                <HubImg src={item.image} fallback={FALLBACK_COVER} alt={item.ceremony} />
                <div>
                  <em>{item.grade}</em>
                  <strong>
                    {item.date.replaceAll("-", ".")} {item.ceremony}
                  </strong>
                  <span>
                    {item.member ?? item.group} · {item.award} · {item.work}
                  </span>
                  <span>출처 {item.source}</span>
                </div>
              </button>
              <a href={item.youtube} target="_blank" rel="noreferrer">
                YouTube 원본 ↗
              </a>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
