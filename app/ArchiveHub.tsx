"use client";

import { useState } from "react";
import type { AwardsArchive, ChartRankings, MusicArchive } from "./archive-hub";
import type { GroupFilter, Video } from "./gallery";

function visibleGroup(group: string, selected: GroupFilter) {
  if (group === "IZ*ONE") return selected === "IVE";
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

function ExternalLinks({ title }: { title: string }) {
  const q = encodeURIComponent(title);
  return (
    <span className="hub-links">
      <a href={`https://www.youtube.com/results?search_query=${q}`} target="_blank" rel="noreferrer">
        YouTube ↗
      </a>
      <a href={`https://www.melon.com/search/total/index.htm?q=${q}`} target="_blank" rel="noreferrer">
        Melon ↗
      </a>
      <a href={`https://open.spotify.com/search/${q}`} target="_blank" rel="noreferrer">
        Spotify ↗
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
  const needle = query.trim().toLowerCase();
  const albums = archive.albums.filter((album) => {
    if (!visibleGroup(album.group, group)) return false;
    if (members.length > 0 && !members.some((name) => album.members.includes(name))) return false;
    if (!needle) return true;
    return [album.group, album.title, ...album.members, ...album.tracks.map((track) => track.title)]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
  const photos = archive.photos.filter((photo) => {
    if (!visibleGroup(photo.group, group)) return false;
    if (members.length > 0 && !members.some((name) => photo.keywords.includes(name))) return false;
    if (!needle) return true;
    return photo.keywords.join(" ").toLowerCase().includes(needle) || photo.album.toLowerCase().includes(needle);
  });
  const boards = charts.charts.map((board) => ({
    ...board,
    entries: board.entries.filter((entry) => group === "all" || entry.group === group),
  }));

  const playQuery = (title: string) => {
    const video = matchVideo(videos, title);
    if (video) onPlay(video);
  };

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
          <h2>앨범 · 수록곡</h2>
        </div>
        <div className="hub-album-list">
          {albums.map((album) => (
            <article key={album.id} className="hub-album">
              <header>
                <strong>{album.title}</strong>
                <span>
                  {album.group} · {album.kind} · {album.released}
                </span>
              </header>
              <ol>
                {album.tracks.map((track) => (
                  <li key={`${album.id}-${track.no}`}>
                    <button type="button" onClick={() => playQuery(track.title)}>
                      <span>{track.no}</span>
                      <span>{track.title}</span>
                      {track.title_track ? <em>TITLE</em> : null}
                    </button>
                    <ExternalLinks title={`${album.group} ${track.title}`} />
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </div>
      </section>

      <section className="hub-card">
        <div className="hub-card-head">
          <h2>콘셉트 포토 · 앨범 사진</h2>
        </div>
        <div className="hub-photo-grid">
          {photos.map((photo) => {
            const video = matchVideo(videos, photo.query);
            const src = video?.thumbnail_url || (video ? `https://i.ytimg.com/vi/${video.video_id}/hqdefault.jpg` : "");
            return (
              <button key={photo.id} type="button" className="hub-photo" onClick={() => setLightbox(photo)}>
                {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="hub-photo-fallback">{photo.album}</span>}
                <strong>{photo.album}</strong>
                <span>
                  {photo.version} · {photo.released}
                </span>
                <span>{photo.source}</span>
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
          {(() => {
            const video = matchVideo(videos, lightbox.query);
            const src = video?.thumbnail_url || (video ? `https://i.ytimg.com/vi/${video.video_id}/hqdefault.jpg` : "");
            return src ? <img src={src} alt="" /> : null;
          })()}
          <p>
            {lightbox.group} · {lightbox.album} · {lightbox.version} · {lightbox.released}
          </p>
          <p>출처 {lightbox.source}</p>
          <p>{lightbox.keywords.join(" · ")}</p>
          {(() => {
            const video = matchVideo(videos, lightbox.query);
            return video ? (
              <button type="button" className="hub-play" onClick={() => onPlay(video)}>
                관련 영상 재생
              </button>
            ) : null;
          })()}
        </div>
      ) : null}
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
                      출처 공식 시상식 · {item.group === "IZ*ONE" ? "Off The Record Official" : item.group === "KiiiKiii" ? "Swing Ent. Official" : "STARSHIP Official"}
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
