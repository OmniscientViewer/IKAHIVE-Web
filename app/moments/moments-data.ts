import { readFileSync } from "node:fs";
import path from "node:path";
import { buildCatalog } from "./moments-catalog";
import { policyRows } from "./moments-snapshot";
import type { MomentsCatalog, MomentsDataset, MomentsMeta, MomentsSourcesFile, PermissionRegistry } from "./moments-types";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data", "moments");

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(DATA, file), "utf8")) as T;
}

function readVersion(): string {
  try {
    const payload = JSON.parse(readFileSync(path.join(ROOT, "public", "moments-version.json"), "utf8")) as { version?: string };
    return typeof payload.version === "string" ? payload.version : "dev";
  } catch {
    return "dev";
  }
}

export interface MomentsPageData {
  catalog: MomentsCatalog;
  meta: MomentsMeta;
}

/** Server-only loader. Every request re-reads the files; no stale cache. */
export function loadMoments(now: Date = new Date()): MomentsPageData {
  const dataset = readJson<MomentsDataset>("photos.json");
  const registry = readJson<PermissionRegistry>("permission-registry.json");
  const sources = readJson<MomentsSourcesFile>("sources.json");
  const catalog = buildCatalog(dataset, registry, now);
  const policy = policyRows(registry);
  const pendingGrants = policy.filter((row) => row.status !== "active" || (row.basis === "official-account" && !row.account_verified)).length;
  const verifiedGrants = policy.filter((row) => row.status === "active" && (row.basis !== "official-account" || row.account_verified)).length;
  return {
    catalog,
    meta: {
      dataMode: catalog.dataMode,
      generatedAt: catalog.generatedAt,
      stats: catalog.stats,
      rejected: catalog.rejected,
      duplicates: catalog.duplicateImages.length,
      merged: catalog.merged.length,
      policy,
      pendingGrants,
      verifiedGrants,
      snapshotVersion: readVersion(),
      sources: sources.sources.map((source) => ({
        id: source.id,
        label: source.label,
        accent: source.accent,
        accounts: source.official_accounts.map((account) => ({
          group: account.group,
          account: account.account,
          url: account.url,
          handleVerified: account.handle_verified,
        })),
      })),
    },
  };
}
