import { parseMobileAspect } from "./aspect";

const VIDEO_ID = /^[\w-]{11}$/;

export async function GET(request: Request) {
  const videoId = new URL(request.url).searchParams.get("v") ?? "";
  if (!VIDEO_ID.test(videoId)) return Response.json({ width: null, height: null }, { status: 400 });
  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const aspect = parseMobileAspect(await response.text(), videoId);
      if (aspect) return Response.json(aspect, { headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" } });
    }
  } catch { /* private, restricted, unavailable or rate-limited metadata */ }
  return Response.json({ width: null, height: null }, { headers: { "Cache-Control": "no-store" } });
}
