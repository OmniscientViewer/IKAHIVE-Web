import { admitPost } from "./moments-contract";
import { MOMENTS_MEMBERS, sortMembers } from "./moments-members";
import type {
  MomentsCatalog,
  MomentsDataset,
  MomentsGroup,
  MomentsImage,
  MomentsMemberSummary,
  MomentsPost,
  MomentsSourceId,
  MomentsStats,
  PermissionRegistry,
} from "./moments-types";

export const SOURCE_IDS: MomentsSourceId[] = ["instagram", "x", "berriz"];

export interface MomentsFilters {
  group: MomentsGroup | "all";
  member: string | null;
  source: MomentsSourceId | "all";
  query: string;
  sort: "newest" | "oldest";
}

export const DEFAULT_FILTERS: MomentsFilters = {
  group: "all",
  member: null,
  source: "all",
  query: "",
  sort: "newest",
};

export function normalizeUrlKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.hostname}${parsed.pathname.replace(/\/+$/, "")}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

export function postDedupeKey(post: MomentsPost): string {
  if (typeof post.post_url === "string" && post.post_url) return `url:${normalizeUrlKey(post.post_url)}`;
  const source = post.source ?? "";
  const account = String(post.account ?? "").replace(/^@/, "").toLowerCase();
  const ref = String(post.source_ref ?? "").trim().toLowerCase();
  if (ref) return `ref:${source}:${account}:${ref}`;
  const caption = String(post.caption ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return `body:${source}:${account}:${post.date}:${caption.slice(0, 80)}`;
}

export function mediaSignature(image: MomentsImage): string {
  return image?.original?.sha256 || image?.id || "";
}

function rankKey(post: MomentsPost): [number, number, string] {
  const verified = post.verification?.status === "verified" ? 0 : 1;
  return [verified, -(post.media?.length ?? 0), String(post.posted_at ?? "")];
}

export function dedupePosts(posts: MomentsPost[]): {
  posts: MomentsPost[];
  merged: Array<{ kept: string; merged: string[] }>;
  conflicts: Array<{ kept: string; dropped: string; reason: string }>;
} {
  const groups = new Map<string, MomentsPost[]>();
  for (const post of posts) {
    const key = postDedupeKey(post);
    const bucket = groups.get(key);
    if (bucket) bucket.push(post);
    else groups.set(key, [post]);
  }
  const merged: Array<{ kept: string; merged: string[] }> = [];
  const conflicts: Array<{ kept: string; dropped: string; reason: string }> = [];
  const result: MomentsPost[] = [];

  for (const bucket of groups.values()) {
    const ranked = [...bucket].sort((left, right) => {
      const a = rankKey(left);
      const b = rankKey(right);
      return a[0] - b[0] || a[1] - b[1] || a[2].localeCompare(b[2]);
    });
    const primary: MomentsPost = { ...ranked[0], media: [...(ranked[0].media ?? [])], members: [...(ranked[0].members ?? [])], hashtags: [...(ranked[0].hashtags ?? [])] };
    const images = new Map<string, MomentsImage>();
    for (const image of primary.media) images.set(mediaSignature(image), image);
    const mergedFrom: string[] = [];
    for (const duplicate of ranked.slice(1)) {
      mergedFrom.push(duplicate.id);
      for (const image of duplicate.media ?? []) if (!images.has(mediaSignature(image))) images.set(mediaSignature(image), image);
      for (const member of duplicate.members ?? []) if (!primary.members.includes(member)) primary.members.push(member);
      for (const tag of duplicate.hashtags ?? []) if (!primary.hashtags.includes(tag)) primary.hashtags.push(tag);
      if ((duplicate.caption ?? "").length > (primary.caption ?? "").length) primary.caption = duplicate.caption;
      if (
        (duplicate.caption ?? "").replace(/\s+/g, " ").trim() !== (primary.caption ?? "").replace(/\s+/g, " ").trim() &&
        !(duplicate.media ?? []).some((image) => images.has(mediaSignature(image)) && primary.media.some((kept) => mediaSignature(kept) === mediaSignature(image)))
      ) {
        conflicts.push({ kept: primary.id, dropped: duplicate.id, reason: "same post identity, different caption and different bytes" });
      }
    }
    primary.media = [...images.values()];
    primary.members = sortMembers(primary.members);
    if (mergedFrom.length) {
      primary.merged_from = mergedFrom;
      merged.push({ kept: primary.id, merged: mergedFrom });
    }
    result.push(primary);
  }
  return { posts: result, merged, conflicts };
}

export function imageDuplicateReport(posts: MomentsPost[]): Array<{ sha256: string; posts: string[] }> {
  const owners = new Map<string, Set<string>>();
  for (const post of posts) {
    for (const image of post.media ?? []) {
      const digest = mediaSignature(image);
      if (!digest) continue;
      const set = owners.get(digest) ?? new Set<string>();
      set.add(post.id);
      owners.set(digest, set);
    }
  }
  return [...owners.entries()]
    .filter(([, set]) => set.size > 1)
    .map(([sha256, set]) => ({ sha256, posts: [...set].sort() }));
}

export function memberSummaries(posts: MomentsPost[]): MomentsMemberSummary[] {
  return MOMENTS_MEMBERS.map((member) => {
    const owned = posts.filter((post) => post.members?.includes(member.name));
    return {
      name: member.name,
      group: member.group,
      posts: owned.length,
      photos: owned.reduce((total, post) => total + (post.media?.length ?? 0), 0),
      latest: owned.reduce<string | null>((latest, post) => (!latest || post.posted_at > latest ? post.posted_at : latest), null),
    };
  });
}

export function catalogStats(posts: MomentsPost[]): MomentsStats {
  const groups: Record<MomentsGroup, number> = { IVE: 0, KiiiKiii: 0 };
  const sources: Record<MomentsSourceId, number> = { instagram: 0, x: 0, berriz: 0 };
  for (const post of posts) {
    groups[post.group] = (groups[post.group] ?? 0) + 1;
    sources[post.source] = (sources[post.source] ?? 0) + 1;
  }
  return {
    posts: posts.length,
    photos: posts.reduce((total, post) => total + (post.media?.length ?? 0), 0),
    groups,
    sources,
    members: memberSummaries(posts),
    latest: posts.reduce<string | null>((latest, post) => (!latest || post.posted_at > latest ? post.posted_at : latest), null),
  };
}

export function buildCatalog(dataset: MomentsDataset, registry: PermissionRegistry, now: Date = new Date()): MomentsCatalog {
  const admitted: MomentsPost[] = [];
  const rejected: Array<{ postId: string; reasons: string[] }> = [];
  for (const post of dataset.posts ?? []) {
    const result = admitPost(post, registry, dataset.data_mode, now);
    if (result.admitted) admitted.push(post);
    else rejected.push({ postId: post.id ?? "?", reasons: [...new Set(result.problems)] });
  }
  const { posts, merged, conflicts } = dedupePosts(admitted);
  for (const conflict of conflicts) rejected.push({ postId: conflict.kept, reasons: [conflict.reason] });
  const ordered = [...posts].sort((left, right) => right.posted_at.localeCompare(left.posted_at));
  return {
    dataMode: dataset.data_mode,
    generatedAt: dataset.generated_at,
    posts: ordered,
    stats: catalogStats(ordered),
    rejected,
    duplicateImages: imageDuplicateReport(ordered),
    merged,
  };
}

export function filterPosts(posts: MomentsPost[], filters: MomentsFilters): MomentsPost[] {
  const member = filters.member;
  const filtered = posts.filter((post) => {
    if (filters.group !== "all" && post.group !== filters.group) return false;
    if (filters.source !== "all" && post.source !== filters.source) return false;
    if (member && !post.members.includes(member)) return false;
    return true;
  });
  return filtered.sort((left, right) =>
    filters.sort === "newest"
      ? right.posted_at.localeCompare(left.posted_at)
      : left.posted_at.localeCompare(right.posted_at),
  );
}
