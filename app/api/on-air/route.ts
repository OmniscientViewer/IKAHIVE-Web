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

type Snapshot = { items: ReturnType<typeof broadcasts>; checked: number };

// A per-instance memo, not unstable_cache: the Next data cache kept the null this
// route produced while data/on-air.json was still missing on main and served it
// across deployments, so the banner stayed 503 after the file existed. GitHub raw
// is a public CDN, so one read per instance per 30s is cheap, and caching the
// failure keeps an outage from turning into a request per visitor.
const TTL_MS = 30_000;
let memo: { at:number; value:Snapshot | null } | null = null;

async function load(): Promise<Snapshot | null> {
  if (memo && Date.now() - memo.at < TTL_MS) return memo.value;
  let value: Snapshot | null = null;
  try {
    const response = await fetch(SOURCE, { cache:"no-store", signal:AbortSignal.timeout(5000) });
    if (response.ok) {
      const payload: Payload = await response.json();
      if (Array.isArray(payload.items)) {
        value = { items:broadcasts(payload.items, channels), checked:Number(payload.checked) || 0 };
      }
    }
  } catch {
    value = null;
  }
  memo = { at:Date.now(), value };
  return value;
}

export async function GET() {
  const headers = {"Cache-Control":"private, no-store"};
  const data = await load();
  if (!data || !(Date.now() - data.checked < MAX_AGE_MS)) return new Response(null,{status:503,headers});
  return Response.json(data,{headers});
}
