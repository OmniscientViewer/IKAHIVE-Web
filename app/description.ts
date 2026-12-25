// Display-only cleanup. The stored description is never rewritten: this runs on
// the way to the screen and keeps the parts a viewer needs.
const PROMO_WORDS =
  /(구독|좋아요|알림\s*설정|멤버십|슈퍼챗|쇼핑|구매|예매|예약|티켓|팬카페|팬클럽|공식\s*(SNS|채널|계정)|official|subscribe|follow\s+us|like\s+and|comment|shop|store|merch|ticket)/i;

const SNS_WORDS = /(instagram|twitter|x\.com|facebook|tiktok|weibo|threads|naver|daum|cafe\.|youtu\.be|youtube\.com|linktr\.ee|forms\.gle)/i;

const URL_ONLY = /^(?:[\s\p{Emoji_Presentation}\p{Extended_Pictographic}]*)(?:https?:\/\/\S+|www\.\S+|@[\w.-]+)(?:[\s\p{Emoji_Presentation}\p{Extended_Pictographic}]*)$/u;

// A line that only names an official account carries information a viewer may
// want (who ran the stream or posted the clip), so it is not promo clutter. The
// Android client has always shown it; the web now matches.
const MENTION_ONLY = /^(?:[\s\p{Emoji_Presentation}\p{Extended_Pictographic}]*)(?:@[\w.-]+)(?:[\s\p{Emoji_Presentation}\p{Extended_Pictographic}]*)$/u;

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, " ").replace(/[·•|｜:：\-–—]+$/g, "").trim().toLowerCase();
}

function isPromoLine(line: string): boolean {
  const text = line.trim();
  if (!text) return false;
  if (MENTION_ONLY.test(text)) return false;
  if (URL_ONLY.test(text)) return true;
  const hasLink = /https?:\/\/|www\.|@[\w.-]{2,}/.test(text);
  if (hasLink && SNS_WORDS.test(text)) return true;
  if (hasLink && PROMO_WORDS.test(text)) return true;
  // A bare "구독과 좋아요 부탁드립니다" style line carries no video information.
  if (PROMO_WORDS.test(text) && text.length <= 60) return true;
  return false;
}

export function simplifiedDescription(text: string | null | undefined): string {
  const source = (text ?? "").replace(/\r\n?/g, "\n");
  if (!source.trim()) return "";
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const raw of source.split("\n")) {
    const line = raw.replace(/[ \t]+$/g, "");
    if (!line.trim()) {
      if (kept.length > 0 && kept[kept.length - 1] !== "") kept.push("");
      continue;
    }
    if (isPromoLine(line)) continue;
    const key = normalizeLine(line);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(line.trim());
  }
  while (kept.length > 0 && kept[kept.length - 1] === "") kept.pop();
  return kept.join("\n").trim();
}

function cleanTag(token: string): string | null {
  const body = token.replace(/^#/, "").replace(/[.,!?)\]}"'”’]+$/g, "").trim();
  if (!body || /^\d+$/.test(body)) return null;
  return /[\p{L}\p{N}_]/u.test(body) ? body : null;
}

function stripHashtags(text: string, hashtags: string[]): string {
  let out = text;
  for (const tag of [...hashtags].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "gu"), "");
  }
  return out;
}

// Berriz Live streams publish nothing but hashtags and the channel handle. The
// cards print the hashtags as chips, so the body keeps only the rest and says
// why it is short; prose descriptions are passed through untouched.
export function descriptionTagOnly(
  text: string,
  hashtags: string[],
): { body: string; note: boolean } {
  const source = (text ?? "").trim();
  if (!source) return { body: source, note: false };
  const everyTag = source.match(/#[\p{L}\p{N}_-]+/gu) ?? [];
  if (everyTag.length === 0) return { body: source, note: false };
  const proseLeft = everyTag
    .sort((a, b) => b.length - a.length)
    .reduce((rest, tag) => stripHashtags(rest, [tag]), source)
    .replace(/@[\w.-]+/g, " ")
    .replace(/https?:\/\/\S+|www\.\S+/g, " ")
    .trim();
  // Tags without a chip (a bare year, for example) stay in the body so nothing
  // the channel published disappears from the screen.
  const leftover = stripHashtags(source, hashtags)
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .filter((line, index, lines) => line || (index > 0 && index < lines.length - 1))
    .join("\n")
    .trim();
  return { body: leftover, note: !/[\p{L}\p{N}]/u.test(proseLeft) };
}

// Only hashtags that exist in the original title or description are shown, in
// their original spelling, without duplicates. Nothing is invented.
export function originalHashtags(video: { description?: string | null; title?: string | null }): string[] {
  const source = `${video.title ?? ""}\n${video.description ?? ""}`;
  const tags: string[] = [];
  const seen = new Set<string>();
  // A "#" glued to a URL path or word is a fragment, not a hashtag.
  for (const match of source.matchAll(/(?<![\p{L}\p{N}_/.:%-])#([^\s#]+)/gu)) {
    const body = cleanTag(match[1]);
    if (!body) continue;
    const key = body.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(`#${body}`);
  }
  return tags;
}
