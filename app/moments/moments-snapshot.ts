import { createHash } from "node:crypto";
import { buildCatalog } from "./moments-catalog";
import type { MomentsDataset, MomentsPost, MomentsPolicyRow, PermissionRegistry } from "./moments-types";

export interface MomentsSnapshot {
  schema: 1;
  version: string;
  generated_at: string;
  data_mode: "preview" | "live";
  counts: { posts: number; photos: number; members: number };
  files: {
    photos: { schema: number; data_mode: string; generated_at: string; posts: MomentsPost[] };
    sources: unknown;
    permissions: { schema: number; updated_at?: string; grants: PermissionRegistry["grants"] };
  };
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function computeVersion(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex").slice(0, 40);
}

export function policyRows(registry: PermissionRegistry): MomentsPolicyRow[] {
  return registry.grants
    .map((grant) => ({
      id: grant.id,
      source: grant.source,
      account: grant.account,
      basis: grant.basis,
      status: grant.status,
      groups: [...(grant.scope?.groups ?? [])],
      members: [...(grant.scope?.members ?? [])],
      evidence: grant.evidence,
      verified_at: grant.verified_at,
      expires_at: grant.expires_at ?? null,
      account_verified: grant.account_verified === true,
    }))
    .sort((left, right) => left.source.localeCompare(right.source) || left.account.localeCompare(right.account) || left.id.localeCompare(right.id));
}

export function buildSnapshot(
  dataset: MomentsDataset,
  registry: PermissionRegistry,
  sources: unknown,
  now: Date = new Date(),
): { snapshot: MomentsSnapshot; version: { schema: 1; version: string; generated_at: string; posts: number; photos: number; data_mode: string } } {
  const catalog = buildCatalog(dataset, registry, now);
  if (catalog.rejected.length) {
    const detail = catalog.rejected.slice(0, 5).map((row) => `${row.postId}: ${row.reasons.join("; ")}`).join("\n");
    throw new Error(`moments snapshot refused ${catalog.rejected.length} row(s):\n${detail}`);
  }
  if (!catalog.posts.length) throw new Error("moments snapshot has no publishable posts");
  const ids = new Set<string>();
  for (const post of catalog.posts) {
    if (ids.has(post.id)) throw new Error(`moments snapshot has a duplicate post id ${post.id}`);
    ids.add(post.id);
  }

  const posts = [...catalog.posts].sort((left, right) => right.posted_at.localeCompare(left.posted_at));
  const version = computeVersion({ data_mode: dataset.data_mode, posts, sources, grants: registry.grants });
  const generatedAt = now.toISOString();
  return {
    snapshot: {
      schema: 1,
      version,
      generated_at: generatedAt,
      data_mode: dataset.data_mode,
      counts: { posts: posts.length, photos: catalog.stats.photos, members: catalog.stats.members.filter((member) => member.posts > 0).length },
      files: {
        photos: { schema: dataset.schema, data_mode: dataset.data_mode, generated_at: dataset.generated_at, posts },
        sources,
        permissions: { schema: registry.schema, updated_at: registry.updated_at, grants: registry.grants },
      },
    },
    version: {
      schema: 1,
      version,
      generated_at: generatedAt,
      posts: posts.length,
      photos: catalog.stats.photos,
      data_mode: dataset.data_mode,
    },
  };
}
