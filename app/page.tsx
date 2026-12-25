import type { Metadata } from "next";
import { cache } from "react";
import { headers } from "next/headers";
import { shouldShowAppGuide } from "./mobile-web-policy";
import { packArchiveContents } from "./archive-transport";
import { catalogContents, catalogLives, catalogNotices, loadCatalog } from "./catalog";
import { type ContentVideo, type SectionTab, type Video } from "./archive-types";
import { GalleryLoader } from "./gallery-loader";
import { loadAwardsArchive, loadMvViews, loadChartContext } from "./archive-hub";
import { loadReleaseNotes } from "./release-notes";
import { loadShortsOriginals } from "./shorts-originals";
import { SyncRefresh } from "./sync-refresh";
import { loadArchiveVideos } from "./youtube-sync";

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
  if (value === "music") return "awards"; // legacy Music links retain access to the chart archive
  if (value === "contents" || value === "shorts" || value === "youtube" || value === "berriz" || value === "awards") return value;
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
    view?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const userAgent = (await headers()).get("user-agent") ?? "";
  if (shouldShowAppGuide(userAgent, params)) {
    return (
      <main data-mobile-app-guide className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-6 px-6 py-10">
        <header>
          <h1 className="text-3xl font-bold tracking-tight">IKAHIVE</h1>
          <p className="mt-2 text-sm text-slate-400">IVE · KiiiKiii Archiving</p>
        </header>
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-lg font-semibold">모바일 서비스 안내</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">모바일 전용 웹의 신규 개발을 종료합니다. Android 앱과 PC 웹은 계속 운영됩니다.</p>
          <a href="/download" className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-[#bca4f4] px-4 font-semibold text-[#141023]">Android 앱 안내</a>
          <a href="/?view=archive" className="mt-3 flex min-h-12 items-center justify-center rounded-xl border border-white/15 px-4 text-sm">기존 웹에서 계속 열람</a>
        </section>
      </main>
    );
  }
  const { catalog, videos, contents, youtubeLives } = await loadHomeArchive();
  const notices = catalogNotices(catalog);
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
        awardsArchive={loadAwardsArchive()}
        mvViews={loadMvViews()}
        shortsOriginals={loadShortsOriginals()}
        chartContext={loadChartContext()}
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
