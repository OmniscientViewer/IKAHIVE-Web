import { unstable_cache } from "next/cache";
import { broadcasts } from "../../on-air";

export const dynamic = "force-dynamic";
const channels = { "UC-Fnix71vRP64WXeo0ikd0Q":"IVE", "UCaHwGJXFb28TekZMf7iFg5Q":"KiiiKiii" };

// The collector sweep already reads these broadcasts, so it publishes their live
// state and this route serves that file. Calling the Data API from here cost three
// units per minute per site visitor, none of them in quota_plan.py, and it starved
// the ingest that shares the key.
const SOURCE = process.env.IKAHIVE_ON_AIR_SOURCE
  || "https://raw.githubusercontent.com/OmniscientViewer/IKAHIVE-Web/main/data/on-air.json";
// Older than this and the state is unknown: a stream that ended while nobody was
// collecting must not keep the banner alive.
const MAX_AGE_MS = 20 * 60 * 1000;

type Payload = { checked?: number; items?: Parameters<typeof broadcasts>[0] };

const lookup = unstable_cache(async () => {
  try {
    const response = await fetch(SOURCE, { cache:"no-store", signal:AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const payload: Payload = await response.json();
    if (!Array.isArray(payload.items)) return null;
    return { items:broadcasts(payload.items, channels), checked:Number(payload.checked) || 0 };
  } catch {
    // Cache failures too. A GitHub outage must not induce per-viewer retries.
    return null;
  }
}, ["on-air-v2", ...Object.keys(channels)], {revalidate:60, tags:["on-air"]});

export async function GET() {
  const headers = {"Cache-Control":"private, no-store"};
  const data = await lookup();
  if (!data || !(Date.now() - data.checked < MAX_AGE_MS)) return new Response(null,{status:503,headers});
  return Response.json(data,{headers});
}
