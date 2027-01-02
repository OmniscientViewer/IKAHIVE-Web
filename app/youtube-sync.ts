import { readFileSync } from "node:fs";
import { memo, readJsonFile } from "./archive-cache";
import path from "node:path";
import type { Video } from "./archive-types";
import { isBlockedBerrizRow, isOperatorChannel } from "./berriz-source";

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
  const stored = readJsonFile<Video[]>("videos.json");
  return stored.filter(video => !isBlockedBerrizRow(video));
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

const UNIT_ALIASES: Array<[string, string[]]> = [
  ["함냐즈", ["하음", "키야"]],
  ["뽀틴즈", ["지유", "하음"]],
  ["뽀뽀틴", ["지유", "하음", "이솔"]],
  ["뽀틴", ["지유", "하음"]],
  ["허수키", ["수이", "키야"]],
  ["안녕즈", ["안유진", "장원영"]],
];

function extractMembers(text: string, group: string | null = null): string[] {
  const members: string[] = [];
  const add = (name: string) => {
    if (MEMBER_GROUP[name] && !members.includes(name)) members.push(name);
  };
  for (const [unit, names] of UNIT_ALIASES) {
    if (text.includes(unit)) names.forEach(add);
  }
  if (text.includes("맏막즈")) {
    if (group === "KiiiKiii") {
      add("이솔");
      add("키야");
    } else if (group === "IVE") {
      add("가을");
      add("이서");
    }
  }
  MEMBER_PATTERN.lastIndex = 0;
  for (const found of text.matchAll(MEMBER_PATTERN)) {
    const start = found.index ?? 0;
    const previous = text[start - 1] ?? "";
    if (start > 0 && /[가-힣]/.test(previous)) continue;
    add(found[0]);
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

function parseTitle(title: string): Pick<Video, "date" | "title" | "member" | "group" | "group_live"> | null {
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

  const groupHint = detectGroupOnly(right);
  const hostMembers = extractMembers(right, groupHint);
  const members = [...hostMembers, ...extractMembers(rawTitle, groupHint)].filter(
    (name, index, list) => list.indexOf(name) === index,
  );
  const groups: string[] = [];
  for (const name of members) {
    const group = MEMBER_GROUP[name];
    if (group && !groups.includes(group)) groups.push(group);
  }
  if (groupHint && !groups.includes(groupHint)) groups.push(groupHint);

  return {
    date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    title: rawTitle.trim(),
    member: members.length > 0 ? members.join(", ") : null,
    group: groups.length > 0 ? groups.join(", ") : null,
    group_live: Boolean(groupHint) && hostMembers.length === 0,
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
  if (externalId && isOperatorChannel(externalId)) return externalId;

  const canonical = html.match(/https:\/\/www\.youtube\.com\/channel\/(UC[\w-]+)/)?.[1];
  if (canonical && isOperatorChannel(canonical)) return canonical;
  // A consent page or a renamed handle can answer with somebody else's id.
  return FALLBACK_CHANNEL_ID;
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
    const entryChannel = tagValue(entry, "yt:channelId");
    if (entryChannel && !isOperatorChannel(entryChannel)) continue;
    seen.add(videoId);

    const parsed = rawTitle ? parseTitle(rawTitle) : null;
    const description = tagValue(entry, "media:description") ?? "";
    const members = [
      ...(parsed?.member ? parsed.member.split(",").map((name) => name.trim()) : []),
      ...extractMembers(description, parsed?.group ?? null),
    ].filter((name, index, list) => name && list.indexOf(name) === index);
    videos.push({
      date: parsed?.date ?? publishedDate(tagValue(entry, "published")),
      title: parsed?.title ?? rawTitle ?? videoId,
      member: members.length > 0 ? members.join(", ") : null,
      group: parsed?.group ?? null,
      group_live: parsed?.group_live ?? false,
      video_id: videoId,
      duration: null,
      thumbnail_url:
        `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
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

export function loadYoutubeLives(): Video[] {
  try {
    const parsed = readJsonFile<Video[]>("youtube_lives.json");
    return Array.isArray(parsed) ? parsed.filter(video => !isBlockedBerrizRow(video)) : [];
  } catch {
    return [];
  }
}

// The archive list is network-backed (RSS probe). One page view reuses it for a
// minute instead of probing again while the client feed keeps the rows fresh.
export function loadArchiveVideos(): Promise<Video[]> {
  return memo("archive-videos", 60_000, collectArchiveVideos);
}

async function collectArchiveVideos(): Promise<Video[]> {
  const stored = readStoredVideos();
  const known = new Set(stored.map((video) => video.video_id));
  const incoming: Video[] = [];

  for (const video of await fetchRssVideos()) {
    if (isBlockedBerrizRow(video)) continue;
    if (known.has(video.video_id)) continue;
    if (!(await isPublicVideo(video.video_id))) continue;
    known.add(video.video_id);
    incoming.push(video);
  }

  return [...incoming, ...stored];
}
