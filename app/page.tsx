import type { Metadata } from "next";
import { catalogContents, catalogLives, catalogNotices, loadCatalog } from "./catalog";
import { loadFeedTimes } from "./feed-times";
import { Gallery, type ContentVideo, type SectionTab, type Video } from "./gallery";
import { SyncRefresh } from "./sync-refresh";
import { loadArchiveVideos } from "./youtube-sync";

const SITE_TITLE = "IKHIVE - IVE,KiiiKiii Archiving Site";

function localIsoDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function videoIdFromParams(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value ? value : null;
}

function tabFromParams(value: string | string[] | undefined): SectionTab {
  if (value === "contents" || value === "shorts" || value === "youtube" || value === "berriz") return value;
  return "berriz";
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
    if (!video.date) return latest;
    if (!latest || video.date > latest) return video.date;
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
  const catalog = loadCatalog();
  const videos = await loadArchiveVideos();
  const contents = catalogContents(catalog);
  const youtubeLives = catalogLives(catalog, "youtube_live");
  const params = await searchParams;
  const videoId = videoIdFromParams(params.v);
  const video = findPlayable(videoId, videos, contents, youtubeLives);
  const isContent = Boolean(video && "category" in video && video.category);
  const description = video
    ? isContent
      ? `${video.group ?? "그룹"} · ${(video as ContentVideo).category} · IVE,KiiiKiii Archiving Site`
      : `${video.member ?? `${video.group ?? "그룹"} 라이브`} · IVE,KiiiKiii Archiving Site`
    : "IVE,KiiiKiii Archiving Site";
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
  }>;
}) {
  const catalog = loadCatalog();
  const videos = await loadArchiveVideos();
  const contents = catalogContents(catalog);
  const youtubeLives = catalogLives(catalog, "youtube_live");
  const notices = catalogNotices(catalog);
  const feedTimes = await loadFeedTimes();
  const params = await searchParams;
  const initialVideoId = videoIdFromParams(params.v);
  const initialTab = tabFromParams(params.tab);
  const lastUpdated = latestDate([...videos, ...contents, ...youtubeLives, ...notices]);

  return (
    <>
      <SyncRefresh />
      <Gallery
        videos={videos}
        contents={contents}
        youtubeLives={youtubeLives}
        notices={notices}
        feedTimes={feedTimes}
        initialVideoId={initialVideoId}
        initialTab={initialTab}
        initialGroup={groupFromParams(params.group)}
        initialMembers={membersFromParams(params.member)}
        initialYear={firstParam(params.year)}
        initialQuery={firstParam(params.q)}
        today={localIsoDate()}
        nowIso={new Date().toISOString()}
        lastUpdated={lastUpdated}
      />
    </>
  );
}
