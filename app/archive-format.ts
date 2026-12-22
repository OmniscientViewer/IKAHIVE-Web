const SIGNATURE_COLORS: Record<string, string> = {
  IVE: "#38BDF8",
  KiiiKiii: "#F472B6",
  가을: "#3B82F6",
  안유진: "#10B981",
  장원영: "#EF4444",
  레이: "#C084FC",
  리즈: "#F97316",
  이서: "#FACC15",
  이솔: "#10B981",
  지유: "#EF4444",
  수이: "#FACC15",
  하음: "#F97316",
  키야: "#A855F7",
};

export const UNKNOWN_ARCHIVE_DATE = "날짜 미상";

function validIsoDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? value
    : null;
}

function dateFromTitle(title: string): string | null {
  const patterns = [
    /(?<!\d)(\d{4})[.-](\d{2})[.-](\d{2})(?!\d)/,
    /(?<!\d)(\d{2})[.-](\d{2})[.-](\d{2})(?!\d)/,
    /(?<!\d)(\d{6})(?!\d)/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(title);
    if (!match) continue;
    const parts = match.slice(1);
    const year = parts.length === 1 ? 2000 + Number(parts[0].slice(0, 2)) : Number(parts[0].length === 2 ? `20${parts[0]}` : parts[0]);
    const month = Number(parts.length === 1 ? parts[0].slice(2, 4) : parts[1]);
    const day = Number(parts.length === 1 ? parts[0].slice(4, 6) : parts[2]);
    const normalized = validIsoDate(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
    if (normalized) return normalized;
  }
  return null;
}

function dateFromPublishedAt(value: string | null | undefined): string | null {
  if (!value) return null;
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (compact) return validIsoDate(`${compact[1]}-${compact[2]}-${compact[3]}`);
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value);
  return iso ? validIsoDate(iso[1]) : null;
}

export function normalizeArchiveDate(
  date: string | null | undefined,
  title: string,
  publishedAt?: string | null,
): string {
  return validIsoDate(date) ?? dateFromTitle(title) ?? dateFromPublishedAt(publishedAt) ?? UNKNOWN_ARCHIVE_DATE;
}

export function archiveDateTimestamp(value: string | null | undefined): number | null {
  const normalized = validIsoDate(value);
  if (!normalized) return null;
  const [year, month, day] = normalized.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function compareArchiveDates(left: string | null | undefined, right: string | null | undefined, oldest = false): number {
  const leftStamp = archiveDateTimestamp(left);
  const rightStamp = archiveDateTimestamp(right);
  if (leftStamp === null || rightStamp === null) {
    if (leftStamp === rightStamp) return 0;
    return leftStamp === null ? 1 : -1;
  }
  return oldest ? leftStamp - rightStamp : rightStamp - leftStamp;
}

export function inferArchiveKeywords(video: {
  title: string;
  description?: string | null;
  group?: string | null;
  shorts?: boolean;
}): { group: "IVE" | "KiiiKiii" | null; members: string[]; categories: string[] } {
  const text = `${video.title}\n${video.description ?? ""}`;
  const group = video.group === "IVE" || video.group === "KiiiKiii"
    ? video.group
    : /\bkiiikiii\b|키키/i.test(text)
      ? "KiiiKiii"
      : /\bive\b|아이브/i.test(text)
        ? "IVE"
        : null;
  const members = ["안유진", "가을", "레이", "장원영", "리즈", "이서", "지유", "이솔", "수이", "하음", "키야"]
    .filter((name) => {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(?<![가-힣])${escaped}(?![가-힣])`).test(text);
    });
  for (const [alias, name] of [["유진", "안유진"], ["원영", "장원영"]] as const) {
    if (new RegExp(`(?<![가-힣])${alias}(?![가-힣])`).test(text) && !members.includes(name)) members.push(name);
  }
  const categories = [
    { pattern: /berriz|베리즈/i, label: "Berriz" },
    { pattern: /\blive\b|라이브/i, label: "Live" },
    { pattern: /\bshorts?\b|쇼츠/i, label: "Shorts" },
    { pattern: /behind|비하인드/i, label: "Behind" },
    { pattern: /직캠|fancam|face\s*cam/i, label: "직캠" },
  ]
    .filter(({ pattern }) => pattern.test(text))
    .map(({ label }) => label);
  if (video.shorts && !categories.includes("Shorts")) categories.push("Shorts");
  return { group, members, categories };
}

export function memberNames(video: { member: string | null }): string[] {
  if (!video.member) return [];
  return video.member
    .split(/[,/&·、|]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

export function signatureColor(name: string): string {
  return SIGNATURE_COLORS[name] ?? "#A1A1AA";
}

export function formatDuration(seconds: number | null): string | null {
  if (seconds == null || Number.isNaN(seconds)) return null;
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remain = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remain).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remain).padStart(2, "0")}`;
}

export function formatDate(date: string | null, noDate = UNKNOWN_ARCHIVE_DATE): string {
  const normalized = validIsoDate(date);
  if (!normalized) return noDate;
  const [year, month, day] = normalized.split("-");
  return `${year}.${month}.${day}`;
}
