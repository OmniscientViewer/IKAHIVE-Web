/** Only read actual video format dimensions, never thumbnail or player UI sizes. */
export type VideoAspect = { width: number; height: number };

export function parseMobileAspect(html: string, videoId: string): VideoAspect | null {
  // YouTube commonly embeds ytInitialPlayerResponse as a JSON object. Scan the
  // balanced object, respecting quoted strings and their escaped characters.
  const marker = /(?:\bytInitialPlayerResponse\b["']?\s*[:=]\s*)(\{)/g;
  for (const match of html.matchAll(marker)) {
    const start = match.index! + match[0].length - 1;
    let depth = 0, quoted = false, escaped = false;
    for (let i = start; i < Math.min(html.length, start + 2_000_000); i++) {
      const ch = html[i];
      if (quoted) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') quoted = false;
        continue;
      }
      if (ch === '"') quoted = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) {
        try {
          const player = JSON.parse(html.slice(start, i + 1));
          if (player.videoDetails?.videoId !== videoId) break;
          const formats = [
            ...(Array.isArray(player.streamingData?.formats) ? player.streamingData.formats : []),
            ...(Array.isArray(player.streamingData?.adaptiveFormats) ? player.streamingData.adaptiveFormats : []),
          ];
          let best: VideoAspect | null = null;
          for (const format of formats) {
            const { width, height, mimeType } = format ?? {};
            if (typeof mimeType !== "string" || !mimeType.startsWith("video/")) continue;
            if (!Number.isInteger(width) || !Number.isInteger(height) || width < 80 || height < 80 || width > 10000 || height > 10000) continue;
            if (!best || width * height > best.width * best.height) best = { width, height };
          }
          if (best) return best;
        } catch { /* alternate markup or blocked page; leave aspect unknown */ }
        break;
      }
    }
  }
  return null;
}
