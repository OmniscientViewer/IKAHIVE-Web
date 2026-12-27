import { signatureColor } from "../archive-format";
import { GROUP_ALIASES, MEMBER_ALIASES } from "../search";
import type { MomentsGroup } from "./moments-types";

export interface MomentsMember {
  name: string;
  english: string;
  group: MomentsGroup;
  color: string;
}

const IVE_MEMBERS: Array<[string, string]> = [
  ["가을", "Gaeul"],
  ["안유진", "Yujin"],
  ["장원영", "Wonyoung"],
  ["레이", "Rei"],
  ["리즈", "Liz"],
  ["이서", "Leeseo"],
];

const KIIIKIII_MEMBERS: Array<[string, string]> = [
  ["지유", "Jiyu"],
  ["이솔", "Isol"],
  ["수이", "Sui"],
  ["하음", "Haum"],
  ["키야", "Kiya"],
];

export const GROUP_ORDER: MomentsGroup[] = ["IVE", "KiiiKiii"];

export const MOMENTS_MEMBERS: MomentsMember[] = [
  ...IVE_MEMBERS.map(([name, english]) => ({ name, english, group: "IVE" as const, color: signatureColor(name) })),
  ...KIIIKIII_MEMBERS.map(([name, english]) => ({ name, english, group: "KiiiKiii" as const, color: signatureColor(name) })),
];

const MEMBER_BY_NAME = new Map(MOMENTS_MEMBERS.map((member) => [member.name, member]));
const ENGLISH_TO_MEMBER = new Map(MOMENTS_MEMBERS.map((member) => [member.english.toLowerCase(), member.name]));

export const GROUP_META: Record<
  MomentsGroup,
  { label: string; tagline: Record<"ko" | "en", string>; accent: string; deep: string; glow: string; aliases: string[] }
> = {
  IVE: {
    label: "IVE",
    tagline: { ko: "여섯 멤버의 순간", en: "Six voices, one moment" },
    accent: "#38BDF8",
    deep: "#0C4A6E",
    glow: "rgba(56, 189, 248, 0.42)",
    aliases: [...(GROUP_ALIASES.IVE ?? ["IVE", "아이브"])],
  },
  KiiiKiii: {
    label: "KiiiKiii",
    tagline: { ko: "다섯 멤버의 첫 장면", en: "Five names, a first scene" },
    accent: "#F472B6",
    deep: "#831843",
    glow: "rgba(244, 114, 182, 0.42)",
    aliases: [...(GROUP_ALIASES.KiiiKiii ?? ["KiiiKiii", "키키"])],
  },
};

export function membersOf(group: MomentsGroup): MomentsMember[] {
  return MOMENTS_MEMBERS.filter((member) => member.group === group);
}

export function memberColor(name: string): string {
  return MEMBER_BY_NAME.get(name)?.color ?? "#94A3B8";
}

export function memberEnglish(name: string): string {
  return MEMBER_BY_NAME.get(name)?.english ?? name;
}

export function memberName(name: string, locale: "ko" | "en"): string {
  return locale === "en" ? memberEnglish(name) : name;
}

export function memberGroup(name: string): MomentsGroup | null {
  return MEMBER_BY_NAME.get(name)?.group ?? null;
}

export function sortMembers(names: string[]): string[] {
  const order = MOMENTS_MEMBERS.map((member) => member.name);
  return [...new Set(names)].sort((left, right) => order.indexOf(left) - order.indexOf(right));
}

// Aliases come from the video archive's search table so a photo and a video
// answer the same name spellings (Korean, English, Japanese).
const ALIAS_TO_MEMBER = new Map<string, string>();
for (const [member, aliases] of Object.entries(MEMBER_ALIASES)) {
  ALIAS_TO_MEMBER.set(member.toLowerCase(), member);
  for (const alias of aliases) ALIAS_TO_MEMBER.set(alias.toLowerCase(), member);
}

export function canonicalMember(value: string): string | null {
  const key = value.trim().toLowerCase();
  if (!key) return null;
  return MEMBER_BY_NAME.get(key)?.name ?? ENGLISH_TO_MEMBER.get(key) ?? ALIAS_TO_MEMBER.get(key) ?? null;
}

const PARTICLES = [
  "이", "가", "은", "는", "을", "를", "의", "에", "도", "만", "과", "와", "랑", "로", "으로",
  "야", "아", "께", "에서", "에게", "부터", "까지", "처럼", "보다", "나", "며", "고", "서", "들", "씩",
];
const SUFFIXES = ["적", "대군", "대감", "님", "씨", "양", "군", "누나", "언니", "오빠", "동생", "선배", "후배"];

function restKeepsName(rest: string): boolean {
  if (!rest) return true;
  for (const particle of [...PARTICLES].sort((a, b) => b.length - a.length)) {
    if (rest.startsWith(particle) && restKeepsName(rest.slice(particle.length))) return true;
  }
  for (const suffix of [...SUFFIXES].sort((a, b) => b.length - a.length)) {
    if (rest.startsWith(suffix) && restKeepsName(rest.slice(suffix.length))) return true;
  }
  return false;
}

function koreanMention(text: string, name: string): boolean {
  let index = text.indexOf(name);
  while (index >= 0) {
    const before = text[index - 1] ?? "";
    const after = text[index + name.length] ?? "";
    const beforeOk = !before || !/[가-힣]/.test(before);
    const afterOk = !/[가-힣]/.test(after) || restKeepsName(after);
    if (beforeOk && afterOk) return true;
    index = text.indexOf(name, index + 1);
  }
  return false;
}

function latinMention(text: string, alias: string): boolean {
  const pattern = new RegExp(`(?<![A-Za-z])${alias.trim().replace(/\s+/g, "\\s+")}(?![A-Za-z])`, "i");
  return pattern.test(text);
}

/** Members named in a caption, honouring Korean word boundaries. */
export function detectMembers(text: string, group?: MomentsGroup): string[] {
  const haystack = text.normalize("NFC");
  const found: string[] = [];
  for (const member of MOMENTS_MEMBERS) {
    if (group && member.group !== group) continue;
    const aliases = [member.name, member.english, ...(MEMBER_ALIASES[member.name] ?? [])];
    const hit = aliases.some((alias) =>
      /[가-힣]/.test(alias) ? koreanMention(haystack, alias) : latinMention(haystack, alias),
    );
    if (hit) found.push(member.name);
  }
  return sortMembers(found);
}

/** First group whose name appears in text, used to route a search query. */
export function detectGroup(text: string): MomentsGroup | null {
  const haystack = text.normalize("NFC");
  for (const group of GROUP_ORDER) {
    const meta = GROUP_META[group];
    if (meta.aliases.some((alias) => (/[가-힣]/.test(alias) ? koreanMention(haystack, alias) : latinMention(haystack, alias)))) {
      return group;
    }
  }
  return null;
}
