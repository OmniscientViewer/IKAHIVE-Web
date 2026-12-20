const VIDEO_ID = /^[\w-]{11}$/;

type AspectPayload = {
  width: number | null;
  height: number | null;
  landscape: boolean;
};

function parseAspect(html: string): AspectPayload {
  const start = html.indexOf('"streamingData"');
  const source = start >= 0 ? html.slice(start, start + 250000) : "";
  const pairs = [...source.matchAll(/"width":(\d+),"height":(\d+)/g)]
    .map((match) => ({ width: Number(match[1]), height: Number(match[2]) }))
    .filter((item) => item.width >= 80 && item.height >= 80);
  if (pairs.length === 0) return { width: null, height: null, landscape: false };
  const best = pairs.reduce((current, item) =>
    item.width * item.height > current.width * current.height ? item : current,
  );
  return {
    width: best.width,
    height: best.height,
    landscape: best.width > best.height,
  };
}

export async function GET(request: Request) {
  const videoId = new URL(request.url).searchParams.get("v") ?? "";
  if (!VIDEO_ID.test(videoId)) {
    return Response.json({ width: null, height: null, landscape: false }, { status: 400 });
  }

  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept-Language": "en",
      },
      cache: "no-store",
    });
    if (!response.ok) {
      return Response.json({ width: null, height: null, landscape: false });
    }
    const html = await response.text();
    return Response.json(parseAspect(html));
  } catch {
    return Response.json({ width: null, height: null, landscape: false });
  }
}
