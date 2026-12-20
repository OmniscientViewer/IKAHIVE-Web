"use client";

import { useEffect, useState } from "react";
import type { AwardsArchive, ChartRankings, MusicArchive } from "./archive-hub";
import type { GroupFilter, Video } from "./gallery";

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

function changeLabel(change: string, delta: number) {
  if (change === "new") return "NEW";
  if (change === "up") return `▲${delta || ""}`;
  if (change === "down") return `▼${delta || ""}`;
  return "–";
}

function photoVideo(videos: Video[], photo: { query: string; member: string | null }) {
  if (photo.member) {
    return matchVideo(videos, `${photo.member} ${photo.query}`) ?? matchVideo(videos, photo.query) ?? matchVideo(videos, photo.member);
  }
  return matchVideo(videos, photo.query);
}

function photoSrc(videos: Video[], photo: { query: string; member: string | null }) {
  const video = photoVideo(videos, photo);
  return video?.thumbnail_url || (video ? `https://i.ytimg.com/vi/${video.video_id}/hqdefault.jpg` : "");
}

function albumCover(videos: Video[], album: MusicArchive["albums"][number], photos: MusicArchive["photos"]) {
  const jacket = photos.find((photo) => photo.album_id === album.id && photo.scope === "jacket");
  if (jacket) {
    const src = photoSrc(videos, jacket);
    if (src) return src;
  }
  const titleTrack = album.tracks.find((track) => track.title_track)?.title ?? album.title;
  return photoSrc(videos, { query: titleTrack, member: null });
}

function AlbumLinks({ album }: { album: MusicArchive["albums"][number] }) {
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
        YouTube Music ↗
      </a>
    </span>
  );
}

export function MusicArchiveView({
  archive,
  charts,
  videos,
  group,
  members,
  query,
  onPlay,
}: {
  archive: MusicArchive;
  charts: ChartRankings;
  videos: Video[];
  group: GroupFilter;
  members: string[];
  query: string;
  onPlay: (video: Video) => void;
}) {
  const [lightbox, setLightbox] = useState<(typeof archive.photos)[number] | null>(null);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [memberTab, setMemberTab] = useState<string | null>(null);
  useEffect(() => {
    const saved = window.sessionStorage.getItem("ikahive-music-album");
    if (saved) setAlbumId(saved);
  }, []);
  useEffect(() => {
    if (albumId) window.sessionStorage.setItem("ikahive-music-album", albumId);
    else window.sessionStorage.removeItem("ikahive-music-album");
  }, [albumId]);
  const needle = query.trim().toLowerCase();
  const albums = archive.albums
    .filter((album) => {
      if (!visibleGroup(album.group, group)) return false;
      if (members.length > 0 && !members.some((name) => album.members.includes(name))) return false;
      if (!needle) return true;
      return [album.group, album.title, album.description, ...album.members, ...album.tracks.map((track) => track.title)]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .sort((a, b) => b.released.localeCompare(a.released) || a.title.localeCompare(b.title));
  const selected = albums.find((album) => album.id === albumId) ?? null;
  const boards = charts.charts.map((board) => ({
    ...board,
    entries: board.entries.filter((entry) => group === "all" || entry.group === group),
  }));

  const playQuery = (title: string) => {
    const video = matchVideo(videos, title);
    if (video) onPlay(video);
  };

  const openAlbum = (id: string) => {
    setAlbumId(id);
    setMemberTab(null);
    setLightbox(null);
    window.scrollTo({ top: 0 });
  };

  if (selected) {
    const albumPhotos = archive.photos.filter((photo) => photo.album_id === selected.id);
    const groupPhotos = albumPhotos.filter((photo) => photo.scope === "group");
    const memberNames = selected.members;
    const activeMember = memberTab && memberNames.includes(memberTab) ? memberTab : memberNames[0] ?? null;
    const memberPhotos = albumPhotos.filter((photo) => photo.scope === "member" && photo.member === activeMember);
    const cover = albumCover(videos, selected, archive.photos);
    return (
      <div className="hub-stack">
        <button type="button" className="hub-back" onClick={() => setAlbumId(null)}>
          ← 앨범 목록으로
        </button>
        <section className="hub-card hub-album-hero">
          {cover ? <img src={cover} alt="" /> : <span className="hub-photo-fallback">{selected.title}</span>}
          <div>
            <p className="hub-kicker">
              {selected.group} · {selected.kind_label} · {selected.released}
            </p>
            <h2>{selected.title}</h2>
            <p>{selected.description}</p>
            <AlbumLinks album={selected} />
          </div>
        </section>
        <section className="hub-card">
          <div className="hub-card-head">
            <h2>전 수록곡</h2>
          </div>
          <ol className="hub-tracklist">
            {selected.tracks.map((track) => (
              <li key={`${selected.id}-${track.no}`}>
                <button type="button" onClick={() => playQuery(track.title)}>
                  <span>{track.no}</span>
                  <span>{track.title}</span>
                  {track.title_track ? <em>TITLE</em> : null}
                </button>
              </li>
            ))}
          </ol>
        </section>
        <section className="hub-card">
          <div className="hub-card-head">
            <h2>공식 단체 콘셉트 포토</h2>
          </div>
          <div className="hub-photo-grid">
            {groupPhotos.map((photo) => {
              const src = photoSrc(videos, photo);
              return (
                <button key={photo.id} type="button" className="hub-photo" onClick={() => setLightbox(photo)}>
                  {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="hub-photo-fallback">{photo.version}</span>}
                  <strong>{photo.version}</strong>
                  <span>
                    {photo.album} · {photo.released}
                  </span>
                  <span>{photo.source}</span>
                </button>
              );
            })}
          </div>
        </section>
        <section className="hub-card">
          <div className="hub-card-head">
            <h2>멤버별 개인 콘셉트 포토</h2>
          </div>
          <div className="hub-member-tabs" role="tablist" aria-label="멤버별 개인 사진">
            {memberNames.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={activeMember === name}
                className={activeMember === name ? "is-active" : ""}
                onClick={() => setMemberTab(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="hub-photo-grid">
            {memberPhotos.map((photo) => {
              const src = photoSrc(videos, photo);
              return (
                <button key={photo.id} type="button" className="hub-photo" onClick={() => setLightbox(photo)}>
                  {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="hub-photo-fallback">{photo.member}</span>}
                  <strong>{photo.version}</strong>
                  <span>
                    {photo.album} · {photo.released}
                  </span>
                  <span>{photo.source}</span>
                  <span>{photo.keywords.join(" · ")}</span>
                </button>
              );
            })}
          </div>
        </section>
        {lightbox ? (
          <div className="hub-lightbox" role="dialog" aria-modal="true">
            <button type="button" className="hub-lightbox-close" onClick={() => setLightbox(null)}>
              ✕
            </button>
            {photoSrc(videos, lightbox) ? <img src={photoSrc(videos, lightbox)} alt="" /> : null}
            <p>
              {lightbox.group} · {lightbox.album} · {lightbox.version} · {lightbox.released}
            </p>
            <p>출처 {lightbox.source}</p>
            <p>{lightbox.keywords.join(" · ")}</p>
            {photoVideo(videos, lightbox) ? (
              <button type="button" className="hub-play" onClick={() => onPlay(photoVideo(videos, lightbox)!)}>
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
          <h2>5대 실시간 차트</h2>
          <p>{charts.updated_at ? `업데이트 ${charts.updated_at.replace("T", " ").slice(0, 16)}` : "차트 준비 중"}</p>
        </div>
        <div className="hub-chart-grid">
          {boards.map((board) => (
            <article key={board.id} className="hub-chart">
              <div className="hub-chart-top">
                <strong>{board.name}</strong>
                <a href={board.source} target="_blank" rel="noreferrer">
                  원문 ↗
                </a>
              </div>
              {board.entries.length === 0 ? (
                <p className="hub-empty">현재 TOP 차트에 IVE · KiiiKiii 곡이 없습니다.</p>
              ) : (
                <ul>
                  {board.entries.map((entry) => (
                    <li key={`${board.id}-${entry.title}`}>
                      <button type="button" onClick={() => playQuery(entry.title)}>
                        <span>#{entry.rank}</span>
                        <span>{entry.title}</span>
                        <em>{changeLabel(entry.change, entry.delta)}</em>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="hub-card">
        <div className="hub-card-head">
          <h2>앨범</h2>
          <p>최신 발매순</p>
        </div>
        <div className="hub-album-grid">
          {albums.map((album) => {
            const cover = albumCover(videos, album, archive.photos);
            return (
              <button key={album.id} type="button" className="hub-album-card" onClick={() => openAlbum(album.id)}>
                {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <span className="hub-photo-fallback">{album.title}</span>}
                <strong>{album.title}</strong>
                <span>
                  {album.group} · {album.kind_label}
                </span>
                <span>{album.released}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function AwardsArchiveView({
  archive,
  videos,
  group,
  query,
  onPlay,
}: {
  archive: AwardsArchive;
  videos: Video[];
  group: GroupFilter;
  query: string;
  onPlay: (video: Video) => void;
}) {
  const needle = query.trim().toLowerCase();
  const awards = archive.awards.filter((item) => {
    if (!visibleGroup(item.group, group)) return false;
    if (!needle) return true;
    return `${item.ceremony} ${item.award} ${item.work} ${item.group}`.toLowerCase().includes(needle);
  });
  const shows = archive.shows.filter((item) => visibleGroup(item.group, group));
  const timeline = archive.timeline.filter((item) => visibleGroup(item.group, group));
  const playQuery = (title: string) => {
    const video = matchVideo(videos, title);
    if (video) onPlay(video);
  };

  return (
    <div className="hub-stack">
      <section className="hub-card">
        <div className="hub-card-head">
          <h2>커리어 약력</h2>
        </div>
        <ol className="hub-timeline">
          {timeline.map((item) => (
            <li key={`${item.date}-${item.text}`}>
              <span>{item.date}</span>
              <strong>{item.group}</strong>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="hub-card">
        <div className="hub-card-head">
          <h2>음방 1위</h2>
        </div>
        <div className="hub-show-grid">
          {shows.map((item) => (
            <button key={`${item.group}-${item.song}`} type="button" className="hub-show" onClick={() => playQuery(item.song)}>
              <strong>{item.song}</strong>
              <span>
                {item.group} · {item.wins} wins
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="hub-card">
        <div className="hub-card-head">
          <h2>시상식 기록</h2>
        </div>
        <div className="hub-award-list">
          {awards.map((item) => {
            const video = matchVideo(videos, item.query);
            const src = video?.thumbnail_url || (video ? `https://i.ytimg.com/vi/${video.video_id}/hqdefault.jpg` : "");
            return (
              <article key={`${item.year}-${item.ceremony}-${item.award}-${item.group}`} className="hub-award">
                <button type="button" onClick={() => playQuery(item.query)}>
                  {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="hub-photo-fallback">{item.ceremony}</span>}
                  <div>
                    <em>{item.grade}</em>
                    <strong>
                      {item.year} {item.ceremony}
                    </strong>
                    <span>
                      {item.group} · {item.award} · {item.work}
                    </span>
                    <span>
                      출처 공식 시상식 · {item.group === "KiiiKiii" ? "Swing Ent. Official" : "STARSHIP Official"}
                    </span>
                  </div>
                </button>
                <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(item.query)}`} target="_blank" rel="noreferrer">
                  YouTube 원본 ↗
                </a>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
