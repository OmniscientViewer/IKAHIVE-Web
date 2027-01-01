import { revalidateTag } from "next/cache.js";
import { createHmac, timingSafeEqual } from "node:crypto";

const REPO = "OmniscientViewer/IKAHIVE-Web";
const HUB_SECRET = process.env.YOUTUBE_HUB_SECRET || "";
const DISPATCH_TOKEN = process.env.GITHUB_DISPATCH_TOKEN || "";
const VERIFY_TOKEN = process.env.WEBSUB_VERIFY_TOKEN || "";
const NO_STORE = { "Cache-Control": "no-store" };
// Direct delivery is explicitly opt-in. Unconfigured deployments use exactly
// the existing repository_dispatch path.
const DIRECT_URL = process.env.WEBSUB_DIRECT_URL || "";
const DIRECT_TOKEN = process.env.WEBSUB_DIRECT_TOKEN || "";
const DIRECT_TIMEOUT_MS = 40_000;
export const maxDuration = 45;

async function tryDirect(videos: string[]): Promise<boolean> {
  if (!DIRECT_URL || !DIRECT_TOKEN || !videos.length) return false;
  try {
    const target = new URL(DIRECT_URL);
    if (target.protocol !== "https:" || target.username || target.password || target.pathname !== "/ingest" || target.search || target.hash) return false;
    const res = await fetch(target, {
      method: "POST",
      headers: { "Authorization": `Bearer ${DIRECT_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ videos }),
      redirect: "error",
      signal: AbortSignal.timeout(DIRECT_TIMEOUT_MS),
      cache: "no-store",
    });
    // A 202/200 means neither collection nor publication has been proved.
    return res.status === 204;
  } catch {
    return false;
  }
}

// The scheduled recovery path remains independent. A signed push may use the
// direct worker, but its failure always falls back to repository_dispatch.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const challenge = url.searchParams.get("hub.challenge");
  const topic = url.searchParams.get("hub.topic");
  const mode = url.searchParams.get("hub.mode");
  if (!challenge) return new Response("missing hub.challenge", { status: 400, headers: NO_STORE });
  // Only the hub that knows our token may confirm a lease on this endpoint.
  if (VERIFY_TOKEN && url.searchParams.get("hub.verify_token") !== VERIFY_TOKEN) {
    return new Response("bad verify token", { status: 403, headers: NO_STORE });
  }
  if (mode === "denied") return new Response("subscription denied", { status: 200, headers: NO_STORE });
  if (topic && !/^https:\/\/www\.youtube\.com\/xml\/feeds\/videos\.xml\?channel_id=[\w-]{24}$/.test(topic)) {
    return new Response("unexpected topic", { status: 400, headers: NO_STORE });
  }
  return new Response(challenge, { status: 200, headers: { ...NO_STORE, "Content-Type": "text/plain" } });
}

function signatureMatches(body: string, header: string | null, secret = HUB_SECRET): boolean {
  if (!secret || !header) return false;
  const [algorithm, digest] = header.split("=");
  if (!digest || (algorithm !== "sha1" && algorithm !== "sha256")) return false;
  const expected = createHmac(algorithm, secret).update(body, "utf8").digest("hex");
  const given = Buffer.from(digest, "hex");
  const wanted = Buffer.from(expected, "hex");
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("x-hub-signature-256") || request.headers.get("x-hub-signature");
  if (!signatureMatches(body, signature)) return new Response("bad signature", { status: 401, headers: NO_STORE });
  const entries = [...body.matchAll(/<yt:videoId>([\w-]{11})<\/yt:videoId>/g)].map(match => match[1]);
  const channels = [...new Set([...body.matchAll(/<yt:channelId>([\w-]{24})<\/yt:channelId>/g)].map(match => match[1]))];
  const videos = [...new Set(entries)].slice(0, 20);
  if (channels.some(id => ["UC-Fnix71vRP64WXeo0ikd0Q","UCaHwGJXFb28TekZMf7iFg5Q"].includes(id))) {
    try { revalidateTag("on-air", {expire:0}); } catch { /* Preserve dispatch during cache outages. */ }
  }
  if (await tryDirect(videos)) return new Response(null, { status: 204, headers: NO_STORE });
  if (!DISPATCH_TOKEN) return new Response("dispatch token missing", { status: 503, headers: NO_STORE });
  const dispatch = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${DISPATCH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "IKAHIVE-WebSub",
    },
    body: JSON.stringify({
      event_type: "youtube-push",
      client_payload: { videos, channels },
    }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!dispatch?.ok) return new Response("dispatch failed", { status: 502, headers: NO_STORE });
  return new Response(null, { status: 204, headers: NO_STORE });
}
