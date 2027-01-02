import { readFileSync } from "node:fs";
import path from "node:path";

type ReviewedClassification = { group: string; member: string; members: string[] };
type ReviewedClassifications = ReadonlyMap<string, ReviewedClassification>;

// The publisher persists the reviewed fields after regenerating the archive.
// Web and snapshot readers also honor that review immediately, including while
// the next publisher pass is pending, without replacing any other row fields.
export function readReviewedClassifications(root = process.cwd()): ReviewedClassifications {
  const payload = JSON.parse(readFileSync(path.join(root, "data", "classification-overrides.json"), "utf8")) as {
    rows: Record<string, ReviewedClassification>;
  };
  if (!payload.rows || typeof payload.rows !== "object" || Array.isArray(payload.rows)) {
    throw new Error("Invalid classification overrides");
  }
  return new Map(Object.entries(payload.rows));
}

export function applyReviewedContent<T extends { video_id: string }>(
  row: T, reviewed: ReviewedClassifications,
): T {
  const override = reviewed.get(row.video_id);
  return override ? { ...row, group: override.group, member: override.member } : row;
}

export function applyReviewedCatalog<T extends { id: string }>(
  row: T, reviewed: ReviewedClassifications,
): T {
  const override = reviewed.get(row.id);
  return override ? { ...row, group: override.group, member: override.member, members: [...override.members] } : row;
}
