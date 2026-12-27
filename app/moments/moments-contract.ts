import { detectMembers, memberGroup } from "./moments-members";
import { checkPermission, kstDay, type PermissionVerdict } from "./moments-permissions";
import type { MomentsDataMode, MomentsImage, MomentsPost, PermissionRegistry } from "./moments-types";

const POST_ID = /^mom-[a-z0-9][a-z0-9-]{2,63}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const HASHTAG = /^#[^\s#]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HTTPS_URL = /^https:\/\/[^\s]+$/;
const SOURCE_HOSTS: Record<string, string> = { instagram: "instagram.com", x: "x.com", berriz: "berriz.ai" };
const ALLOWED_SUFFIX = /\.(?:svg|png|jpe?g|webp|avif)$/i;
const MIN_LONG_EDGE = 1000;
const MAX_MEDIA = 20;
const RESIZE_KEYS = new Set(["w", "h", "width", "height", "s", "crop", "fit", "resize", "size", "maxwidth", "maxheight"]);

export function hasResizeParams(url: string): boolean {
  try {
    const parsed = new URL(url);
    for (const key of parsed.searchParams.keys()) {
      if (RESIZE_KEYS.has(key.toLowerCase())) return true;
    }
    const stp = parsed.searchParams.get("stp") ?? "";
    return /(?:^|_)s\d{2,}x\d{2,}/.test(stp);
  } catch {
    return false;
  }
}

function hostMatchesSource(url: string, source: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const expected = SOURCE_HOSTS[source] ?? "";
    return Boolean(expected) && (host === expected || host.endsWith(`.${expected}`));
  } catch {
    return false;
  }
}

function mediaPathProblem(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/moments-media/")) return "path must live under /moments-media/";
  if (path.includes("..") || path.includes("//")) return "path is not canonical";
  if (!ALLOWED_SUFFIX.test(path)) return "unsupported media suffix";
  return null;
}

export function validateImage(image: MomentsImage, mode: MomentsDataMode, where: string): string[] {
  const problems: string[] = [];
  if (!image || typeof image !== "object") return [`${where}: image must be an object`];
  if (!image.id || typeof image.id !== "string") problems.push(`${where}: missing image id`);
  if (!image.alt || typeof image.alt !== "string") problems.push(`${where}: missing alt text`);
  const original = image.original;
  if (!original || typeof original !== "object") return [...problems, `${where}: missing original`];
  if (original.transcoded !== false) problems.push(`${where}: original must not be transcoded`);
  const width = Number.isInteger(original.width) ? original.width : 0;
  const height = Number.isInteger(original.height) ? original.height : 0;
  if (width <= 0 || height <= 0) problems.push(`${where}: original needs positive integer width/height`);
  else if (Math.max(width, height) < MIN_LONG_EDGE) {
    problems.push(`${where}: original ${width}x${height} is below the ${MIN_LONG_EDGE}px long edge`);
  }
  if (!Number.isInteger(original.bytes) || original.bytes <= 0) problems.push(`${where}: original needs a positive byte size`);
  if (typeof original.sha256 !== "string" || !HEX64.test(original.sha256)) problems.push(`${where}: original needs a sha256`);
  const pathProblem = mediaPathProblem(original.path);
  if (pathProblem) problems.push(`${where}: original ${pathProblem}`);

  if (mode === "live") {
    if (original.placeholder) problems.push(`${where}: live media cannot be a placeholder`);
    if (typeof original.source_url !== "string" || !HTTPS_URL.test(original.source_url)) {
      problems.push(`${where}: live media needs the https source_url`);
    } else if (hasResizeParams(original.source_url)) {
      problems.push(`${where}: source_url points at a resized derivative`);
    }
  } else {
    if (original.placeholder !== true) problems.push(`${where}: preview media must be marked placeholder`);
    if (original.source_url !== null) problems.push(`${where}: preview media must not claim a source_url`);
  }

  const thumb = image.thumb;
  if (thumb) {
    if (typeof thumb.path !== "string" || thumb.path === original.path) problems.push(`${where}: thumb must be a separate file`);
    if (!Number.isInteger(thumb.width) || !Number.isInteger(thumb.height) || thumb.width <= 0 || thumb.height <= 0) {
      problems.push(`${where}: thumb needs positive integer width/height`);
    } else if (width > 0 && height > 0 && thumb.width * thumb.height >= width * height) {
      problems.push(`${where}: thumb must be smaller than the original`);
    }
    if (typeof thumb.sha256 !== "string" || !HEX64.test(thumb.sha256)) problems.push(`${where}: thumb needs a sha256`);
    if (!Number.isInteger(thumb.bytes) || thumb.bytes <= 0) problems.push(`${where}: thumb needs a positive byte size`);
    const thumbProblem = mediaPathProblem(thumb.path);
    if (thumbProblem) problems.push(`${where}: thumb ${thumbProblem}`);
  }
  return problems;
}

export function validatePost(post: MomentsPost, mode: MomentsDataMode): string[] {
  const problems: string[] = [];
  const postId = typeof post.id === "string" && POST_ID.test(post.id) ? post.id : "?";
  if (postId === "?") problems.push(`${post.id ?? "?"}: id must look like mom-ive-ig-001`);
  if (!(post.source in SOURCE_HOSTS)) problems.push(`${postId}: unknown source ${post.source}`);
  if (post.group !== "IVE" && post.group !== "KiiiKiii") {
    problems.push(`${postId}: unknown group ${post.group}`);
    return problems;
  }

  const members = Array.isArray(post.members) ? post.members : [];
  if (!Array.isArray(post.members)) problems.push(`${postId}: members must be a list`);
  if (new Set(members).size !== members.length) problems.push(`${postId}: duplicate members`);
  for (const member of members) {
    const group = memberGroup(member);
    if (!group) problems.push(`${postId}: unknown member ${member}`);
    else if (group !== post.group) problems.push(`${postId}: ${member} belongs to ${group}, not ${post.group}`);
  }

  const instant = new Date(post.posted_at);
  if (Number.isNaN(instant.getTime()) || !/[+-]\d{2}:\d{2}$|Z$/.test(post.posted_at ?? "")) {
    problems.push(`${postId}: posted_at must be an ISO instant with an offset`);
  } else if (typeof post.date !== "string" || !DATE.test(post.date)) {
    problems.push(`${postId}: date must be YYYY-MM-DD`);
  } else if (kstDay(instant) !== post.date) {
    problems.push(`${postId}: date ${post.date} is not the Asia/Seoul day of posted_at`);
  }

  if (typeof post.caption !== "string" || !post.caption.trim()) problems.push(`${postId}: caption must be a non-empty string`);
  if (!Array.isArray(post.hashtags)) problems.push(`${postId}: hashtags must be a list`);
  else {
    for (const tag of post.hashtags) {
      if (typeof tag !== "string" || !HASHTAG.test(tag)) problems.push(`${postId}: invalid hashtag ${String(tag)}`);
    }
  }

  if (!post.account || typeof post.account !== "string") problems.push(`${postId}: missing account`);
  if (!post.account_name || typeof post.account_name !== "string") problems.push(`${postId}: missing account_name`);

  if (mode === "live") {
    if (typeof post.post_url !== "string" || !HTTPS_URL.test(post.post_url)) problems.push(`${postId}: live post needs an https post_url`);
    else if (!hostMatchesSource(post.post_url, post.source)) problems.push(`${postId}: post_url host does not match ${post.source}`);
  } else if (post.post_url !== null) {
    problems.push(`${postId}: preview post must not claim a post_url`);
  }
  if (typeof post.source_ref !== "string" || !post.source_ref.trim()) problems.push(`${postId}: missing source_ref`);

  const media = Array.isArray(post.media) ? post.media : [];
  if (!Array.isArray(post.media) || media.length === 0) problems.push(`${postId}: media must be a non-empty list`);
  if (media.length > MAX_MEDIA) problems.push(`${postId}: ${media.length} images exceeds the ${MAX_MEDIA} per-post cap`);
  const imageIds = new Set<string>();
  const hashes = new Set<string>();
  media.forEach((image, index) => {
    problems.push(...validateImage(image, mode, `${postId}/media[${index}]`));
    if (image?.id) {
      if (imageIds.has(image.id)) problems.push(`${postId}: duplicate image id ${image.id}`);
      imageIds.add(image.id);
    }
    const digest = image?.original?.sha256;
    if (typeof digest === "string") {
      if (hashes.has(digest)) problems.push(`${postId}: duplicate image bytes ${digest.slice(0, 12)}`);
      hashes.add(digest);
    }
  });

  if (!post.permission_ref || typeof post.permission_ref !== "string") problems.push(`${postId}: missing permission_ref`);
  if (!post.verification || typeof post.verification !== "object") {
    problems.push(`${postId}: missing verification block`);
  } else {
    const allowed = mode === "live" ? ["verified"] : ["preview", "verified"];
    if (!allowed.includes(post.verification.status)) {
      problems.push(`${postId}: verification status ${post.verification.status} is not allowed in ${mode} mode`);
    }
    if (!post.verification.checked_at) problems.push(`${postId}: verification.checked_at is required`);
    if (!post.verification.method) problems.push(`${postId}: verification.method is required`);
  }

  if (mode === "live" && post.preview) problems.push(`${postId}: preview rows cannot be published live`);
  if (mode === "preview" && post.preview !== true) problems.push(`${postId}: preview dataset rows must set preview: true`);

  const text = [post.caption ?? "", (post.hashtags ?? []).join(" "), post.account_name ?? ""].join(" ");
  const mentioned = detectMembers(text);
  for (const member of mentioned) {
    const group = memberGroup(member);
    if (group !== post.group) problems.push(`${postId}: text names ${member} of ${group}`);
  }
  const supported = detectMembers(text, post.group);
  for (const member of members) {
    if (!supported.includes(member)) problems.push(`${postId}: declared member ${member} has no evidence in the post text`);
  }
  return problems;
}

export interface Admitting {
  admitted: boolean;
  permission: PermissionVerdict;
  problems: string[];
}

export function admitPost(
  post: MomentsPost,
  registry: PermissionRegistry,
  mode: MomentsDataMode,
  now: Date = new Date(),
): Admitting {
  const problems = validatePost(post, mode);
  const permission = checkPermission(post, registry, mode, now);
  if (permission.status === "rejected") problems.push(...permission.reasons);
  return { admitted: permission.status !== "rejected" && problems.length === 0, permission, problems };
}
