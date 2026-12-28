import { unstable_cache } from "next/cache";
import { broadcasts } from "../../on-air";

export const dynamic = "force-dynamic";
const channels = { "UC-Fnix71vRP64WXeo0ikd0Q":"IVE", "UCaHwGJXFb28TekZMf7iFg5Q":"KiiiKiii" };
const key = process.env.IKAHIVE_LIVE_API_KEY;

async function youtube(resource: string, params: Record<string,string>) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + resource);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, {
    headers: {"X-Goog-Api-Key": key!}, cache:"no-store", signal:AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("YouTube unavailable");
  const {items} = await response.json();
  if (!Array.isArray(items)) throw Error("Invalid YouTube response");
  return items;
}

// One shared lookup per cache window, independent of visitor count and query parameters.
const lookup = unstable_cache(async () => {
  try {
    const lists = await Promise.all(Object.keys(channels).map(channel =>
      youtube("playlistItems", {playlistId:"UU"+channel.slice(2), part:"contentDetails",
        maxResults:"25", fields:"items(contentDetails/videoId)"})
    ));
    const ids = [...new Set(lists.flat().map(item => item.contentDetails?.videoId)
      .filter(id => typeof id === "string" && /^[\w-]{11}$/.test(id)))];
    const videos = ids.length ? await youtube("videos", {
      id:ids.join(","), part:"snippet,status,liveStreamingDetails,contentDetails",
      fields:"items(id,snippet(channelId,title,liveBroadcastContent),status(privacyStatus,embeddable,uploadStatus),liveStreamingDetails(actualStartTime,actualEndTime,scheduledStartTime,concurrentViewers),contentDetails(duration))",
    }) : [];
    return {items:broadcasts(videos,channels), checked:Date.now()};
  } catch {
    // Cache failures too. A quota or network outage must not induce per-viewer retries.
    return null;
  }
}, ["on-air-v1", ...Object.keys(channels)], {revalidate:60, tags:["on-air"]});

export async function GET() {
  const headers = {"Cache-Control":"private, no-store"};
  if (!key) return new Response(null,{status:204,headers});
  const data = await lookup();
  if (!data || Date.now()-data.checked > 150000) return new Response(null,{status:503,headers});
  return Response.json(data,{headers});
}
