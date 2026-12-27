import { memberGroup, detectMembers } from "./moments-members";
import type { MomentsDataMode, MomentsPost, PermissionGrant, PermissionRegistry } from "./moments-types";

export const ALLOWED_BASES = ["official-account", "written-permission", "public-domain", "preview-placeholder"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL = /^https:\/\/[^\s]+$/;

export interface PermissionVerdict {
  status: "verified" | "preview" | "rejected";
  grantId: string | null;
  basis: string | null;
  reasons: string[];
}

export function normalizeAccount(value: unknown): string {
  return String(value ?? "").trim().replace(/^@/, "").toLowerCase();
}

export function kstDay(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function postText(post: MomentsPost): string {
  return [post.caption ?? "", (post.hashtags ?? []).join(" "), post.account_name ?? ""].join(" ");
}

function supportedMembers(post: MomentsPost, grant: PermissionGrant): Set<string> {
  const declared = (post.members ?? []).filter(Boolean);
  const scopeMembers = grant.scope?.members ?? [];
  if (declared.length && declared.length === scopeMembers.length && declared.every((name) => scopeMembers.includes(name))) {
    return new Set(declared);
  }
  return new Set(detectMembers(postText(post), post.group).filter((name) => declared.includes(name)));
}

export function checkPermission(
  post: MomentsPost,
  registry: PermissionRegistry,
  mode: MomentsDataMode,
  now: Date = new Date(),
): PermissionVerdict {
  const grant = registry.grants.find((entry) => entry.id === post.permission_ref) ?? null;
  if (!grant) {
    return {
      status: "rejected",
      grantId: null,
      basis: null,
      reasons: [`permission grant ${post.permission_ref ?? "?"} is not registered`],
    };
  }
  const reasons: string[] = [];
  const basis = typeof grant.basis === "string" ? grant.basis : null;

  if (!basis || !ALLOWED_BASES.includes(basis)) reasons.push(`grant basis ${basis ?? "null"} is not allowed`);
  if (grant.status !== "active") reasons.push(`grant is ${grant.status}`);
  if (post.source !== grant.source) reasons.push("grant source does not match the post");
  if (normalizeAccount(post.account) !== normalizeAccount(grant.account)) reasons.push("grant account does not match the post");

  if (basis === "preview-placeholder") {
    if (mode === "live") reasons.push("preview placeholders cannot be published live");
    if (post.preview !== true) reasons.push("preview grant used by a non-preview row");
  } else if (post.preview) {
    reasons.push("preview row needs a preview-placeholder grant");
  }

  if (typeof grant.evidence !== "string" || !URL.test(grant.evidence)) reasons.push("grant evidence must be an https URL");
  if (typeof grant.verified_at !== "string" || !DATE.test(grant.verified_at)) {
    reasons.push("grant verified_at must be YYYY-MM-DD");
  } else if (basis !== "preview-placeholder") {
    if (!grant.reviewer || !grant.reviewer.trim()) reasons.push("grant needs the reviewer who confirmed it");
    if (basis === "official-account" && grant.account_verified !== true) {
      reasons.push("official account is not confirmed by the platform API");
    }
  }

  if (grant.expires_at) {
    if (!DATE.test(grant.expires_at)) {
      reasons.push("grant expires_at must be YYYY-MM-DD");
    } else if (new Date(`${grant.expires_at}T00:00:00+09:00`).getTime() < new Date(`${kstDay(now)}T00:00:00+09:00`).getTime()) {
      reasons.push("grant expired");
    }
  }

  const groups = grant.scope?.groups ?? [];
  if (!groups.includes(post.group)) reasons.push(`grant does not cover group ${post.group}`);
  const scopeMembers = grant.scope?.members ?? [];
  if (scopeMembers.length) {
    const declared = post.members ?? [];
    if (!declared.length || !declared.every((name) => scopeMembers.includes(name))) {
      reasons.push("grant member scope does not cover every tagged member");
    }
  }

  for (const member of post.members ?? []) {
    if (memberGroup(member) !== post.group) reasons.push(`${member} is not a ${post.group} member`);
  }

  if (reasons.length) {
    return { status: "rejected", grantId: grant.id, basis, reasons: [...new Set(reasons)] };
  }
  if (post.preview === true) {
    return { status: "preview", grantId: grant.id, basis, reasons: [] };
  }
  const unsupported = (post.members ?? []).filter((name) => !supportedMembers(post, grant).has(name));
  if (unsupported.length) {
    return {
      status: "rejected",
      grantId: grant.id,
      basis,
      reasons: [`member evidence missing for ${unsupported.join(", ")}`],
    };
  }
  return { status: "verified", grantId: grant.id, basis, reasons: [] };
}
