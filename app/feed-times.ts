const REVALIDATE_SECONDS = 60;
const CHANNEL_IDS = [
  "UC-Fnix71vRP64WXeo0ikd0Q",
  "UCaHwGJXFb28TekZMf7iFg5Q",
  "UCrc2h8rVQ8reval5l8bYzcw",
] as const;

export type FeedTimes = Record<string, string>;

function tagValue(entry: string, tag: string): string | null {
  const match = entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return match?.[1]?.trim() || null;
}

async function fetchRssTimes(channelId: string): Promise<FeedTimes> {
  try {
    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!response.ok) return {};
    const xml = await response.text();
    const times: FeedTimes = {};
    for (const entry of xml.split("<entry>").slice(1)) {
      const videoId = tagValue(entry, "yt:videoId");
      const published = tagValue(entry, "published");
      if (videoId && published) times[videoId] = published;
    }
    return times;
  } catch {
    return {};
  }
}

export async function loadFeedTimes(): Promise<FeedTimes> {
  const maps = await Promise.all(CHANNEL_IDS.map((channelId) => fetchRssTimes(channelId)));
  return Object.assign({}, ...maps);
}
