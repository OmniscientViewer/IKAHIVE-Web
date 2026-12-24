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
  // Zero is the collector's "not verified yet" placeholder, not a playable length:
  // showing 0:00 invents a badge the source never proved.
  const total = Math.floor(seconds);
  if (total <= 0) return null;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remain = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remain).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remain).padStart(2, "0")}`;
}

export function formatDate(date: string | null, noDate = "날짜 없음"): string {
  if (!date) return noDate;
  const [year, month, day] = date.split("-");
  return `${year}.${month}.${day}`;
}
