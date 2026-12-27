export type MomentsGroup = "IVE" | "KiiiKiii";
export type MomentsSourceId = "instagram" | "x" | "berriz";
export type MomentsDataMode = "preview" | "live";
export type MomentsLocale = "ko" | "en";
export type MomentsTheme = "light" | "dark";

export interface OriginalAsset {
  path: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  mime: string;
  transcoded: boolean;
  placeholder?: boolean;
  source_url: string | null;
}

export interface ThumbAsset {
  path: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  mime: string;
}

export interface MomentsImage {
  id: string;
  alt: string;
  original: OriginalAsset;
  thumb?: ThumbAsset;
}

export interface MomentsVerification {
  status: "verified" | "preview" | "rejected";
  checked_at: string;
  method: string;
  evidence?: string;
}

export interface MomentsPost {
  id: string;
  preview?: boolean;
  source: MomentsSourceId;
  account: string;
  account_name: string;
  post_url: string | null;
  source_ref: string;
  posted_at: string;
  date: string;
  group: MomentsGroup;
  members: string[];
  caption: string;
  hashtags: string[];
  permission_ref: string;
  media: MomentsImage[];
  verification: MomentsVerification;
  merged_from?: string[];
  merged_source_refs?: string[];
}

export interface MomentsDataset {
  schema: number;
  data_mode: MomentsDataMode;
  generated_at: string;
  posts: MomentsPost[];
}

export interface PermissionScope {
  groups: string[];
  members: string[];
}

export interface PermissionGrant {
  id: string;
  source: string;
  account: string;
  basis: string;
  status: string;
  scope: PermissionScope;
  evidence: string;
  verified_at: string;
  expires_at?: string | null;
  reviewer?: string | null;
  account_verified?: boolean;
  note?: string;
}

export interface PermissionRegistry {
  schema: number;
  updated_at?: string;
  notes?: string;
  grants: PermissionGrant[];
}

export interface MomentsSourceEntry {
  group: MomentsGroup;
  account: string;
  url: string;
  handle_verified: boolean;
  permission_grant: string;
}

export interface MomentsSourceDefinition {
  id: MomentsSourceId;
  label: string;
  accent: string;
  host: string;
  official_accounts: MomentsSourceEntry[];
}

export interface MomentsSourcesFile {
  schema: number;
  updated_at?: string;
  sources: MomentsSourceDefinition[];
}

export interface MomentsProblem {
  postId: string;
  reasons: string[];
}

export interface MomentsMemberSummary {
  name: string;
  group: MomentsGroup;
  posts: number;
  photos: number;
  latest: string | null;
}

export interface MomentsStats {
  posts: number;
  photos: number;
  groups: Record<MomentsGroup, number>;
  sources: Record<MomentsSourceId, number>;
  members: MomentsMemberSummary[];
  latest: string | null;
}

export interface MomentsCatalog {
  dataMode: MomentsDataMode;
  generatedAt: string;
  posts: MomentsPost[];
  stats: MomentsStats;
  rejected: MomentsProblem[];
  duplicateImages: Array<{ sha256: string; posts: string[] }>;
  merged: Array<{ kept: string; merged: string[] }>;
}

export interface MomentsPolicyRow {
  id: string;
  source: string;
  account: string;
  basis: string;
  status: string;
  groups: string[];
  members: string[];
  evidence: string;
  verified_at: string;
  expires_at: string | null;
  account_verified: boolean;
}

export interface MomentsMeta {
  dataMode: MomentsDataMode;
  generatedAt: string;
  stats: MomentsStats;
  rejected: MomentsProblem[];
  duplicates: number;
  merged: number;
  policy: MomentsPolicyRow[];
  pendingGrants: number;
  verifiedGrants: number;
  snapshotVersion: string;
  sources: Array<{
    id: MomentsSourceId;
    label: string;
    accent: string;
    accounts: Array<{ group: MomentsGroup; account: string; url: string; handleVerified: boolean }>;
  }>;
}
