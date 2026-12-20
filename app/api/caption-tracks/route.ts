const VIDEO_ID = /^[\w-]{11}$/;

type CaptionTrack = {
  languageCode?: string;
  kind?: string;
  vssId?: string;
  languageName?: string;
};

function extractJsonArray(source: string, marker: string): unknown[] | null {
  const start = source.indexOf(marker);
  if (start < 0) return null;
  const arrayStart = source.indexOf("[", start + marker.length);
  if (arrayStart < 0) return null;
  let depth = 0;
  for (let index = arrayStart; index < source.length; index += 1) {
    const char = source[index];
    if (char === "[") depth += 1;
    if (char === "]") {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(source.slice(arrayStart, index + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function parseCaptionTracks(html: string): CaptionTrack[] {
  const raw = extractJsonArray(html, '"captionTracks":') ?? [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      languageCode: typeof item.languageCode === "string" ? item.languageCode : undefined,
      kind: typeof item.kind === "string" ? item.kind : undefined,
      vssId: typeof item.vssId === "string" ? item.vssId : undefined,
      languageName:
        typeof item.languageName === "string"
          ? item.languageName
          : typeof (item.name as { simpleText?: string } | undefined)?.simpleText === "string"
            ? (item.name as { simpleText: string }).simpleText
            : undefined,
    }));
}

export async function GET(request: Request) {
  const videoId = new URL(request.url).searchParams.get("v") ?? "";
  if (!VIDEO_ID.test(videoId)) {
    return Response.json({ tracks: [] }, { status: 400 });
  }

  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept-Language": "ko",
      },
      cache: "no-store",
    });
    if (!response.ok) return Response.json({ tracks: [] });
    const html = await response.text();
    return Response.json({ tracks: parseCaptionTracks(html) });
  } catch {
    return Response.json({ tracks: [] });
  }
}
