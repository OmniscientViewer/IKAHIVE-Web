import type { Metadata } from "next";
import { Gallery, type Video } from "./gallery";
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

function latestDate(videos: Video[]): string | null {
  return videos.reduce<string | null>((latest, video) => {
    if (!video.date) return latest;
    if (!latest || video.date > latest) return video.date;
    return latest;
  }, null);
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ v?: string | string[] }>;
}): Promise<Metadata> {
  const videos = await loadArchiveVideos();
  const videoId = videoIdFromParams((await searchParams).v);
  const video = videoId ? videos.find((item) => item.video_id === videoId) : null;
  const title = video ? video.title : "전지적시청자의시점";
  const description = video
    ? `${video.member ?? `${video.group ?? "그룹"} 라이브`} · IVE, KiiiKiii Berriz Live Archive`
    : "IVE, KiiiKiii Berriz Live Archive";
  const image = video?.thumbnail_url ?? videos[0]?.thumbnail_url ?? undefined;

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
  searchParams: Promise<{ v?: string | string[] }>;
}) {
  const videos = await loadArchiveVideos();
  const params = await searchParams;
  const initialVideoId = videoIdFromParams(params.v);

  return (
    <>
      <SyncRefresh />
      <Gallery
        videos={videos}
        initialVideoId={initialVideoId}
        today={localIsoDate()}
        lastUpdated={latestDate(videos)}
      />
    </>
  );
}
