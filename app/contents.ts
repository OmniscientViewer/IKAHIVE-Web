import { readFileSync } from "node:fs";
import path from "node:path";
import type { ContentVideo } from "./archive-types";
import { readJsonFile } from "./archive-cache";
import { applyReviewedContent, readReviewedClassifications } from "./classification-overrides";

const MEMBER_ORDER = ["가을", "안유진", "장원영", "레이", "리즈", "이서", "이솔", "지유", "수이", "하음", "키야"];

const MEMBER_ALIASES: Array<[string, string]> = [
  ["장원영", "장원영"],
  ["안유진", "안유진"],
  ["JANG WONYOUNG", "장원영"],
  ["JANGWONYOUNG", "장원영"],
  ["AN YUJIN", "안유진"],
  ["WONYOUNG", "장원영"],
  ["ANYUJIN", "안유진"],
  ["LEESEO", "이서"],
  ["LEE SEO", "이서"],
  ["LEESOL", "이솔"],
  ["LEE SOL", "이솔"],
  ["GAEUL", "가을"],
  ["YUJIN", "안유진"],
  ["HAUM", "하음"],
  ["JIYU", "지유"],
  ["가을", "가을"],
  ["레이", "레이"],
  ["리즈", "리즈"],
  ["이서", "이서"],
  ["이솔", "이솔"],
  ["수이", "수이"],
  ["지유", "지유"],
  ["하음", "하음"],
  ["키야", "키야"],
  ["REI", "레이"],
  ["LIZ", "리즈"],
  ["SUI", "수이"],
  ["KYA", "키야"],
];

const UNIT_ALIASES: Array<[string, string[]]> = [
  ["함냐즈", ["하음", "키야"]],
  ["뽀틴즈", ["지유", "하음"]],
  ["뽀뽀틴", ["지유", "하음", "이솔"]],
  ["뽀틴", ["지유", "하음"]],
  ["허수키", ["수이", "키야"]],
  ["안녕즈", ["안유진", "장원영"]],
  ["맏막즈", []],
];

const KOREAN_NAMES = MEMBER_ALIASES.filter(([alias]) => /[가-힣]/.test(alias)).map(([alias]) => alias);
const ENGLISH_NAMES = MEMBER_ALIASES.filter(([alias]) => !/[가-힣]/.test(alias)).map(([alias]) => alias);
const KOREAN_PATTERN = new RegExp(KOREAN_NAMES.sort((a, b) => b.length - a.length).join("|"), "g");
const ENGLISH_PATTERN = new RegExp(
  `(?<![A-Za-z])(${ENGLISH_NAMES.sort((a, b) => b.length - a.length).map((name) => name.replaceAll(" ", "\\s+")).join("|")})(?![A-Za-z])`,
  "gi",
);
const ALIAS_TO_MEMBER = Object.fromEntries(
  MEMBER_ALIASES.map(([alias, member]) => [alias.replaceAll(" ", "").toUpperCase(), member]),
);
const HANGUL = /[가-힣]/;

function extractMembers(title: string, group: string | null): string[] {
  const members: string[] = [];
  const add = (name: string) => {
    if (name && !members.includes(name)) members.push(name);
  };

  for (const [unit, names] of UNIT_ALIASES) {
    if (!title.includes(unit)) continue;
    if (unit === "맏막즈") {
      if (group === "KiiiKiii") {
        add("이솔");
        add("키야");
      } else if (group === "IVE") {
        add("가을");
        add("이서");
      }
      continue;
    }
    names.forEach(add);
  }

  KOREAN_PATTERN.lastIndex = 0;
  ENGLISH_PATTERN.lastIndex = 0;
  for (const match of title.matchAll(KOREAN_PATTERN)) {
    const found = match[0];
    const start = match.index ?? 0;
    if (start > 0 && HANGUL.test(title[start - 1] ?? "")) continue;
    add(found);
  }
  for (const match of title.matchAll(ENGLISH_PATTERN)) {
    const member = ALIAS_TO_MEMBER[match[0].replaceAll(/\s+/g, "").toUpperCase()];
    if (member) add(member);
  }
  return members.sort((a, b) => MEMBER_ORDER.indexOf(a) - MEMBER_ORDER.indexOf(b));
}

export function loadArchiveContents(): ContentVideo[] {
  const filePath = path.join(process.cwd(), "contents.json");
  try {
    const parsed = readJsonFile<ContentVideo[]>(path.basename(filePath));
    if (!Array.isArray(parsed)) return [];
    const reviewed = readReviewedClassifications();
    return parsed.map((video) => {
      if (reviewed.has(video.video_id)) return applyReviewedContent(video, reviewed);
      if (video.member) return video;
      const members = extractMembers(video.title ?? "", video.group);
      return { ...video, member: members.length > 0 ? members.join(", ") : null };
    });
  } catch {
    return [];
  }
}
