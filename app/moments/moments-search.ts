import { searchTokens, tokenMatchesHaystack } from "../search";
import { canonicalMember, detectGroup, detectMembers, GROUP_META, memberEnglish } from "./moments-members";
import { SOURCE_IDS } from "./moments-catalog";
import type { MomentsPost, MomentsSourceId, MomentsGroup } from "./moments-types";

export interface ParsedQuery {
  text: string;
  group: MomentsGroup | null;
  member: string | null;
  source: MomentsSourceId | null;
  account: string | null;
  after: string | null;
  before: string | null;
}

const FIELD = /^(group|member|source|after|before|from|author|account):(.+)$/i;

/** Split `member:원영 from:instagram` style operators from free text. */
export function parseQuery(query: string): ParsedQuery {
  const parsed: ParsedQuery = { text: "", group: null, member: null, source: null, account: null, after: null, before: null };
  const free: string[] = [];
  for (const token of query.trim().split(/\s+/).filter(Boolean)) {
    const match = token.match(FIELD);
    if (!match) {
      if (/^@[a-z0-9._]+$/i.test(token)) parsed.account = token.slice(1).toLowerCase();
      else free.push(token);
      continue;
    }
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === "group") {
      parsed.group = value.toLowerCase() === "ive" || value === "아이브" ? "IVE" : value.toLowerCase().startsWith("kiii") || value === "키키" ? "KiiiKiii" : null;
    } else if (field === "member") {
      parsed.member = canonicalMember(value);
    } else if (field === "source" || field === "from") {
      const candidate = value.toLowerCase();
      parsed.source = SOURCE_IDS.find((id) => id === candidate) ?? null;
    } else if (field === "after" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      parsed.after = value;
    } else if (field === "before" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      parsed.before = value;
    } else if (field === "author" || field === "account") {
      parsed.account = value.replace(/^@/, "").toLowerCase() || null;
    }
  }
  parsed.text = free.join(" ").trim();
  if (!parsed.group) parsed.group = detectGroup(parsed.text);
  if (!parsed.member && parsed.text && !/^[#@]/.test(parsed.text)) {
    const named = detectMembers(parsed.text, parsed.group ?? undefined);
    parsed.member = named.length === 1 ? named[0] : null;
  }
  return parsed;
}

export function searchHaystack(post: MomentsPost): string {
  const members = post.members.flatMap((name) => [name, memberEnglish(name)]);
  const text = [
    post.caption,
    post.hashtags.join(" "),
    post.group,
    GROUP_META[post.group].aliases.join(" "),
    post.source,
    post.account,
    `@${post.account}`,
    post.account_name,
    post.date,
    members.join(" "),
  ]
    .join("\n")
    .normalize("NFC");
  return `${text}\n${text.toLowerCase()}`;
}

export function matchesQuery(post: MomentsPost, query: ParsedQuery): boolean {
  if (query.group && post.group !== query.group) return false;
  if (query.member && !post.members.includes(query.member)) return false;
  if (query.source && post.source !== query.source) return false;
  if (query.account && post.account.toLowerCase() !== query.account) return false;
  if (query.after && post.date < query.after) return false;
  if (query.before && post.date > query.before) return false;
  if (!query.text) return true;
  const haystack = searchHaystack(post);
  return searchTokens(query.text).every((token) => tokenMatchesHaystack(haystack, token));
}

export function scorePost(post: MomentsPost, query: ParsedQuery): number {
  if (!query.text) return 0;
  const text = query.text.toLowerCase();
  let score = 0;
  for (const member of post.members) {
    if (member.toLowerCase() === text || memberEnglish(member).toLowerCase() === text) score += 30;
  }
  for (const tag of post.hashtags) {
    if (tag.toLowerCase().slice(1) === text.replace(/^#/, "")) score += 20;
  }
  if (post.group.toLowerCase() === text) score += 15;
  if (post.account.toLowerCase() === text.replace(/^@/, "")) score += 15;
  if (post.caption.toLowerCase().includes(text)) score += 5;
  return score;
}

export function searchPosts(posts: MomentsPost[], rawQuery: string): MomentsPost[] {
  const query = parseQuery(rawQuery);
  return posts
    .filter((post) => matchesQuery(post, query))
    .map((post) => ({ post, score: scorePost(post, query) }))
    .sort((left, right) => right.score - left.score || right.post.posted_at.localeCompare(left.post.posted_at))
    .map((entry) => entry.post);
}

export function activeQueryChips(query: ParsedQuery): Array<{ field: string; label: string }> {
  const chips: Array<{ field: string; label: string }> = [];
  if (query.group) chips.push({ field: "group", label: query.group });
  if (query.member) chips.push({ field: "member", label: query.member });
  if (query.source) chips.push({ field: "source", label: query.source });
  if (query.account) chips.push({ field: "account", label: `@${query.account}` });
  if (query.after) chips.push({ field: "after", label: query.after });
  if (query.before) chips.push({ field: "before", label: query.before });
  return chips;
}
