import type { Metadata } from "next";
import { cache } from "react";
import { packArchiveContents } from "./archive-transport";
import { catalogContents, catalogLives, catalogNotices, loadCatalog } from "./catalog";
import { type ContentVideo, type SectionTab, type Video } from "./archive-types";
import { GalleryLoader } from "./gallery-loader";
import { loadAwardsArchive, loadChartRankings, loadMusicArchive, loadMvViews } from "./archive-hub";
import { loadReleaseNotes } from "./release-notes";
import { SyncRefresh } from "./sync-refresh";
import { loadArchiveVideos } from "./youtube-sync";
import { archiveDateTimestamp } from "./archive-format";

const SITE_TITLE = "IKAHIVE - IVE · KiiiKiii Archiving";

// Metadata and the page share a request-local snapshot. There is no
// cross-request cache: new data still loads on the next request.
const loadHomeArchive = cache(async () => {
  const catalog = loadCatalog();
  const videos = await loadArchiveVideos();
  return {
    catalog,
    videos,
    contents: catalogContents(catalog),
    youtubeLives: catalogLives(catalog, "youtube_live"),
  };
});

function localIsoDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function videoIdFromParams(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value ? value : null;
}

function tabFromParams(value: string | string[] | undefined): SectionTab | null {
  if (value === "contents" || value === "shorts" || value === "youtube" || value === "berriz" || value === "music" || value === "awards") return value;
  return null;
}

function firstParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function groupFromParams(value: string | string[] | undefined): "IVE" | "KiiiKiii" | null {
  const group = firstParam(value);
  return group === "IVE" || group === "KiiiKiii" ? group : null;
}

function membersFromParams(value: string | string[] | undefined): string[] {
  return firstParam(value)
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

function latestDate(videos: Array<{ date: string | null }>): string | null {
  return videos.reduce<string | null>((latest, video) => {
    const stamp = archiveDateTimestamp(video.date);
    if (stamp === null) return latest;
    if (!latest || stamp > (archiveDateTimestamp(latest) ?? 0)) return video.date;
    return latest;
  }, null);
}

function findPlayable(
  videoId: string | null,
  videos: Video[],
  contents: ContentVideo[],
  youtubeLives: Video[],
): Video | ContentVideo | null {
  if (!videoId) return null;
  return (
    videos.find((item) => item.video_id === videoId) ??
    youtubeLives.find((item) => item.video_id === videoId) ??
    contents.find((item) => item.video_id === videoId) ??
    null
  );
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ v?: string | string[]; tab?: string | string[] }>;
}): Promise<Metadata> {
  const { videos, contents, youtubeLives } = await loadHomeArchive();
  const params = await searchParams;
  const videoId = videoIdFromParams(params.v);
  const video = findPlayable(videoId, videos, contents, youtubeLives);
  const isContent = Boolean(video && "category" in video && video.category);
  const description = video
    ? isContent
      ? `${video.group ?? "그룹"} · ${(video as ContentVideo).category} · IVE · KiiiKiii Archiving`
      : `${video.member ?? `${video.group ?? "그룹"} 라이브`} · IVE · KiiiKiii Archiving`
    : "IVE · KiiiKiii Archiving";
  const image = video?.thumbnail_url ?? videos[0]?.thumbnail_url ?? contents[0]?.thumbnail_url ?? undefined;

  return {
    title: SITE_TITLE,
    description,
    openGraph: {
      title: SITE_TITLE,
      description,
      type: "video.other",
      images: image ? [{ url: image, alt: SITE_TITLE }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: SITE_TITLE,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{
    v?: string | string[];
    tab?: string | string[];
    group?: string | string[];
    member?: string | string[];
    year?: string | string[];
    q?: string | string[];
    channel?: string | string[];
  }>;
}) {
  const { catalog, videos, contents, youtubeLives } = await loadHomeArchive();
  const notices = catalogNotices(catalog);
  const params = await searchParams;
  const initialVideoId = videoIdFromParams(params.v);
  const initialTab = tabFromParams(params.tab);
  const lastUpdated = latestDate([...videos, ...contents, ...youtubeLives, ...notices]);
  const releaseNotes = loadReleaseNotes();

  return (
    <>
      <SyncRefresh version={process.env.VERCEL_GIT_COMMIT_SHA || "local"} />
      <GalleryLoader
        videos={videos}
        contentsTransport={packArchiveContents(contents)}
        youtubeLives={youtubeLives}
        notices={notices}
        archiveCount={catalog.length}
        releaseNotes={releaseNotes}
        musicArchive={loadMusicArchive()}
        mvViews={loadMvViews()}
        awardsArchive={loadAwardsArchive()}
        chartRankings={loadChartRankings()}
        initialVideoId={initialVideoId}
        initialTab={initialTab}
        initialGroup={groupFromParams(params.group)}
        initialMembers={membersFromParams(params.member)}
        initialYear={firstParam(params.year)}
        initialQuery={firstParam(params.q)}
        initialChannel={firstParam(params.channel)}
        today={localIsoDate()}
        lastUpdated={lastUpdated}
      />
    </>
  );
}
