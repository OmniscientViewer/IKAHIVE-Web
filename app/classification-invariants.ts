// Classification rules that a published row must not break. They are the same
// rules the archive tests have always asserted; the difference is that a row
// which breaks them is now quarantined at the publisher instead of stopping the
// website build. Nothing here reads the archive, so it is safe to import from
// server code, CLI tools and tests.

export const GROUPS = ["IVE", "KiiiKiii"] as const;
export type Group = (typeof GROUPS)[number];

export const GROUP_MEMBERS: Record<Group, string[]> = {
  IVE: ["가을", "안유진", "장원영", "레이", "리즈", "이서"],
  KiiiKiii: ["지유", "이솔", "수이", "하음", "키야"],
};

export type ClassificationRow = {
  id?: string;
  video_id?: string;
  group?: string | null;
  members?: string[] | null;
};

const memberLane = new Map<string, Group>();
for (const group of GROUPS) for (const member of GROUP_MEMBERS[group]) memberLane.set(member, group);

export function rowId(row: ClassificationRow): string {
  return String(row.id ?? row.video_id ?? "");
}

export function groupsOf(row: ClassificationRow): string[] {
  return (row.group ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Reasons a row cannot be published as classified. Empty means it is fine. */
export function classificationViolations(row: ClassificationRow): string[] {
  const reasons: string[] = [];
  const groups = groupsOf(row);
  const known = groups.filter((group): group is Group => (GROUPS as readonly string[]).includes(group));
  if (groups.length !== known.length) {
    reasons.push(`unknown-group:${groups.filter((group) => !(GROUPS as readonly string[]).includes(group)).join(",")}`);
  }
  const members = (row.members ?? []).map((member) => String(member).trim()).filter(Boolean);
  const unknown = members.filter((member) => !memberLane.has(member));
  if (unknown.length) reasons.push(`unknown-member:${unknown.join(",")}`);
  // A row that names two groups must carry members from each of them. A single
  // lane's members under a two-group label is the signal that a new upload was
  // classified from a description mention instead of the actual lineup.
  if (known.length > 1 && members.length) {
    const lanes = new Set(known);
    const covered = new Set(members.map((member) => memberLane.get(member)).filter(Boolean) as Group[]);
    const missing = [...lanes].filter((group) => !covered.has(group));
    if (missing.length) reasons.push(`mixed-group-missing-members:${missing.join(",")}`);
  }
  return reasons;
}

export function isPublishable(row: ClassificationRow): boolean {
  return classificationViolations(row).length === 0;
}

/** Rows that must be held back, with the reason the publisher should record. */
export function findViolations(rows: ClassificationRow[]): { id: string; reason: string }[] {
  const out: { id: string; reason: string }[] = [];
  for (const row of rows) {
    const id = rowId(row);
    const reasons = classificationViolations(row);
    if (id && reasons.length) out.push({ id, reason: reasons.join("; ") });
  }
  return out;
}

export function dropQuarantined<T extends ClassificationRow>(rows: T[], quarantined: Set<string>): T[] {
  if (!quarantined.size) return rows;
  return rows.filter((row) => {
    const id = rowId(row);
    // Notices and chart rows do not carry a video id we gate on.
    return !id || !quarantined.has(id);
  });
}
