import type { Metadata } from "next";
import { loadArchiveContents } from "./contents";
import { Gallery, type ContentVideo, type SectionTab, type Video } from "./gallery";
import { loadArchiveSns, loadYoutubeLives } from "./sns";
import { SyncRefresh } from "./sync-refresh";
import { loadArchiveVideos } from "./youtube-sync";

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
  if (value === "contents" || value === "youtube" || value === "sns") return value;
  return "berriz";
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
  const videos = await loadArchiveVideos();
  const contents = loadArchiveContents();
  const youtubeLives = loadYoutubeLives();
  const params = await searchParams;
  const videoId = videoIdFromParams(params.v);
  const video = findPlayable(videoId, videos, contents, youtubeLives);
  const isContent = Boolean(video && "category" in video && video.category);
  const title = video ? video.title : "전지적시청자의시점";
  const description = video
    ? isContent
      ? `${video.group ?? "그룹"} · ${(video as ContentVideo).category} · IVE,KiiiKiii Archiving Site`
      : `${video.member ?? `${video.group ?? "그룹"} 라이브`} · IVE,KiiiKiii Archiving Site`
    : "IVE,KiiiKiii Archiving Site";
  const image = video?.thumbnail_url ?? videos[0]?.thumbnail_url ?? contents[0]?.thumbnail_url ?? undefined;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "video.other",
      images: image ? [{ url: image, alt: title }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string | string[]; tab?: string | string[] }>;
}) {
  const videos = await loadArchiveVideos();
  const contents = loadArchiveContents();
  const youtubeLives = loadYoutubeLives();
  const snsPosts = loadArchiveSns();
  const params = await searchParams;
  const initialVideoId = videoIdFromParams(params.v);
  const initialTab = tabFromParams(params.tab);
  const lastUpdated = latestDate([...videos, ...contents, ...youtubeLives, ...snsPosts]);

  return (
    <>
      <SyncRefresh />
      <Gallery
        videos={videos}
        contents={contents}
        youtubeLives={youtubeLives}
        snsPosts={snsPosts}
        initialVideoId={initialVideoId}
        initialTab={initialTab}
        today={localIsoDate()}
        lastUpdated={lastUpdated}
      />
    </>
  );
}
