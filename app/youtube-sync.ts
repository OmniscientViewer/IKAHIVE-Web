import { readFileSync } from "node:fs";
import path from "node:path";
import type { Video } from "./gallery";

const CHANNEL_HANDLE = "@Omniscient_Viewpoint";
const FALLBACK_CHANNEL_ID = "UCrc2h8rVQ8reval5l8bYzcw";
const REVALIDATE_SECONDS = 60;
const UNAVAILABLE_TITLES = new Set(["[private video]", "[deleted video]", "[unavailable video]"]);

const MEMBER_GROUP: Record<string, "IVE" | "KiiiKiii"> = {
  안유진: "IVE",
  가을: "IVE",
  레이: "IVE",
  장원영: "IVE",
  리즈: "IVE",
  이서: "IVE",
  지유: "KiiiKiii",
  이솔: "KiiiKiii",
  수이: "KiiiKiii",
  하음: "KiiiKiii",
  키야: "KiiiKiii",
};

const MEMBER_NAMES = Object.keys(MEMBER_GROUP).sort((a, b) => b.length - a.length);
const MEMBER_PATTERN = new RegExp(MEMBER_NAMES.join("|"), "g");
const TITLE_PATTERN = /^(\d{6})\s*(.*?)\s*\|\|\s*(.+)$/;
const GROUP_ALIASES: Array<[string, "IVE" | "KiiiKiii"]> = [
  ["kiiikiii", "KiiiKiii"],
  ["키키", "KiiiKiii"],
  ["아이브", "IVE"],
  ["ive", "IVE"],
];
const PLATFORM_TOKENS = /berriz|베리즈|live|라이브|youtube|유튜브/gi;

function readStoredVideos(): Video[] {
  const filePath = path.join(process.cwd(), "videos.json");
  return JSON.parse(readFileSync(filePath, "utf8")) as Video[];
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&")
    .trim();
}

function tagValue(block: string, tag: string): string | null {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return match ? decodeXml(match[1]) : null;
}

function attrValue(block: string, tag: string, attr: string): string | null {
  const match = block.match(new RegExp(`<${tag}[^>]*\\s${attr}="([^"]+)"`));
  return match ? decodeXml(match[1]) : null;
}

function isUnavailableTitle(title: string | null): boolean {
  return UNAVAILABLE_TITLES.has((title ?? "").trim().toLowerCase());
}

function extractMembers(right: string): string[] {
  const members: string[] = [];
  for (const found of right.matchAll(MEMBER_PATTERN)) {
    if (!members.includes(found[0])) members.push(found[0]);
  }
  return members;
}

function detectGroupOnly(right: string): "IVE" | "KiiiKiii" | null {
  const cleaned = right.replace(PLATFORM_TOKENS, " ").replace(/[\s|/·,_\-]+/g, "").trim().toLowerCase();
  if (!cleaned) return null;
  for (const [alias, group] of GROUP_ALIASES) {
    if (cleaned === alias || cleaned.includes(alias)) return group;
  }
  return null;
}

function parseTitle(title: string): Pick<Video, "date" | "title" | "member" | "group"> | null {
  const match = TITLE_PATTERN.exec(title.trim());
  if (!match) return null;

  const [, rawDate, rawTitle, right] = match;
  const year = 2000 + Number(rawDate.slice(0, 2));
  const month = Number(rawDate.slice(2, 4));
  const day = Number(rawDate.slice(4, 6));
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  const members = extractMembers(right);
  const groups: string[] = [];
  for (const name of members) {
    const group = MEMBER_GROUP[name];
    if (group && !groups.includes(group)) groups.push(group);
  }
  if (members.length === 0) {
    const groupOnly = detectGroupOnly(right);
    if (groupOnly) groups.push(groupOnly);
  }

  return {
    date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    title: rawTitle.trim(),
    member: members.length > 0 ? members.join(", ") : null,
    group: groups.length > 0 ? groups.join(", ") : null,
  };
}

function publishedDate(value: string | null): string | null {
  if (!value) return null;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

async function resolveChannelId(): Promise<string> {
  const html = await fetchText(`https://www.youtube.com/${CHANNEL_HANDLE}`);
  if (!html) return FALLBACK_CHANNEL_ID;

  const externalId = html.match(/"externalId":"(UC[\w-]+)"/)?.[1];
  if (externalId) return externalId;

  const canonical = html.match(/https:\/\/www\.youtube\.com\/channel\/(UC[\w-]+)/)?.[1];
  return canonical ?? FALLBACK_CHANNEL_ID;
}

async function isPublicVideo(videoId: string): Promise<boolean> {
  try {
    const response = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        next: { revalidate: REVALIDATE_SECONDS },
      },
    );
    if (response.status === 401 || response.status === 403 || response.status === 404) return false;
    return response.ok;
  } catch {
    return true;
  }
}

function parseRssEntries(xml: string): Video[] {
  const videos: Video[] = [];
  const seen = new Set<string>();

  for (const entry of xml.split("<entry>").slice(1)) {
    const videoId = tagValue(entry, "yt:videoId");
    const rawTitle = tagValue(entry, "title") ?? tagValue(entry, "media:title");
    if (!videoId || seen.has(videoId) || isUnavailableTitle(rawTitle)) continue;
    seen.add(videoId);

    const parsed = rawTitle ? parseTitle(rawTitle) : null;
    videos.push({
      date: parsed?.date ?? publishedDate(tagValue(entry, "published")),
      title: parsed?.title ?? rawTitle ?? videoId,
      member: parsed?.member ?? null,
      group: parsed?.group ?? null,
      video_id: videoId,
      duration: null,
      thumbnail_url:
        attrValue(entry, "media:thumbnail", "url") ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  }

  return videos;
}

async function fetchRssVideos(): Promise<Video[]> {
  const channelId = await resolveChannelId();
  const xml = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`);
  if (!xml) return [];
  return parseRssEntries(xml);
}

export async function loadArchiveVideos(): Promise<Video[]> {
  const stored = readStoredVideos();
  const known = new Set(stored.map((video) => video.video_id));
  const incoming: Video[] = [];

  for (const video of await fetchRssVideos()) {
    if (known.has(video.video_id)) continue;
    if (!(await isPublicVideo(video.video_id))) continue;
    known.add(video.video_id);
    incoming.push(video);
  }

  return [...incoming, ...stored];
}
