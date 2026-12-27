import { terms } from "./content-terms.mjs";
import { localTitle, localTag } from "./content-locales.mjs";

const CHOSEONG = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const JUNGSUNG = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"];
const JONGSUNG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

const KEYBOARD_JAMO: Record<string, string> = {
  q: "ㅂ",
  w: "ㅈ",
  e: "ㄷ",
  r: "ㄱ",
  t: "ㅅ",
  y: "ㅛ",
  u: "ㅕ",
  i: "ㅑ",
  o: "ㅐ",
  p: "ㅔ",
  a: "ㅁ",
  s: "ㄴ",
  d: "ㅇ",
  f: "ㄹ",
  g: "ㅎ",
  h: "ㅗ",
  j: "ㅓ",
  k: "ㅏ",
  l: "ㅣ",
  z: "ㅋ",
  x: "ㅌ",
  c: "ㅊ",
  v: "ㅍ",
  b: "ㅠ",
  n: "ㅜ",
  m: "ㅡ",
  Q: "ㅃ",
  W: "ㅉ",
  E: "ㄸ",
  R: "ㄲ",
  T: "ㅆ",
  O: "ㅒ",
  P: "ㅖ",
};

const COMPOUND_VOWELS: Record<string, string> = {
  ㅗㅏ: "ㅘ",
  ㅗㅐ: "ㅙ",
  ㅗㅣ: "ㅚ",
  ㅜㅓ: "ㅝ",
  ㅜㅔ: "ㅞ",
  ㅜㅣ: "ㅟ",
  ㅡㅣ: "ㅢ",
};

const COMPOUND_FINALS: Record<string, string> = {
  ㄱㅅ: "ㄳ",
  ㄴㅈ: "ㄵ",
  ㄴㅎ: "ㄶ",
  ㄹㄱ: "ㄺ",
  ㄹㅁ: "ㄻ",
  ㄹㅂ: "ㄼ",
  ㄹㅅ: "ㄽ",
  ㄹㅌ: "ㄾ",
  ㄹㅍ: "ㄿ",
  ㄹㅎ: "ㅀ",
  ㅂㅅ: "ㅄ",
};

const SPLIT_FINALS: Record<string, [string, string]> = {
  ㄳ: ["ㄱ", "ㅅ"],
  ㄵ: ["ㄴ", "ㅈ"],
  ㄶ: ["ㄴ", "ㅎ"],
  ㄺ: ["ㄹ", "ㄱ"],
  ㄻ: ["ㄹ", "ㅁ"],
  ㄼ: ["ㄹ", "ㅂ"],
  ㄽ: ["ㄹ", "ㅅ"],
  ㄾ: ["ㄹ", "ㅌ"],
  ㄿ: ["ㄹ", "ㅍ"],
  ㅀ: ["ㄹ", "ㅎ"],
  ㅄ: ["ㅂ", "ㅅ"],
};

const SYNONYM_GROUPS = [
  ["아이브", "ive", "アイヴ"],
  ["키키", "kiiikiii", "キキ"],
  ["아이즈원", "iz*one", "izone", "アイズワン"],
  ["프리데뷔", "pre-debut", "predebut", "데뷔전", "데뷔 전", "pre debut"],
  ["프듀48", "produce 48", "produce48", "프로듀스48", "프로듀스 48"],
  ["안유진", "yujin", "ユジン"],
  ["가을", "gaeul", "ガウル"],
  ["레이", "rei", "レイ"],
  ["장원영", "wonyoung", "ウォニョン"],
  ["리즈", "liz", "リズ"],
  ["이서", "leeseo", "イソ"],
  ["지유", "jiyu"],
  ["이솔", "leesol"],
  ["수이", "sui"],
  ["하음", "haum"],
  ["키야", "kya"],
  ["러브다이브", "love dive", "lovedive"],
  ["아이엠", "i am", "iam"],
  ["애프터라이크", "after like", "afterlike"],
  ["해야", "heya"],
  ["배디", "baddie"],
  ["일레븐", "eleven"],
  ["라비앙로즈", "la vie en rose", "lavieenrose"],
  ["비올레타", "violeta"],
  ["피에스타", "fiesta"],
  ["환상동화", "secret story of the swan", "secretstoryoftheswan"],
  ["파노라마", "panorama"],
  ["지락실", "지구오락실", "earth arcade"],
] as const;

const MEMBER_ALIASES: Record<string, string[]> = {
  안유진: ["안유진", "Yujin", "ユジン"],
  가을: ["가을", "Gaeul", "ガウル"],
  레이: ["레이", "Rei", "レイ"],
  장원영: ["장원영", "Wonyoung", "ウォニョン"],
  리즈: ["리즈", "Liz", "リズ"],
  이서: ["이서", "Leeseo", "イソ"],
  지유: ["지유", "Jiyu"],
  이솔: ["이솔", "Leesol"],
  수이: ["수이", "Sui"],
  하음: ["하음", "Haum"],
  키야: ["키야", "Kya"],
};

const GROUP_ALIASES: Record<string, string[]> = {
  IVE: ["아이브", "IVE", "アイヴ"],
  KiiiKiii: ["키키", "KiiiKiii", "キキ"],
};

export type SearchableVideo = {
  date: string | null;
  title: string;
  member: string | null;
  group: string | null;
  video_id: string;
  description?: string | null;
  category?: string;
  era_tags?: string[] | null;
  playlists?: string[] | null;
};

type SearchDocument = {
  text: string;
  compact?: string;
  choseong?: string;
};

type CachedSearchDocument = {
  title: string;
  date: string | null;
  member: string | null;
  group: string | null;
  description: string | null | undefined;
  category: string | undefined;
  eraTags: string[];
  playlists: string[];
  extras: string[];
  haystack: string;
};

// Cache by record identity, not by video ID or a delimiter-joined string.
// Entries are collectible when the current archive records are replaced.
const haystackCache = new WeakMap<SearchableVideo, CachedSearchDocument>();

export function toChoseong(value: string): string {
  return value.replace(/[가-힣]/g, (char) =>
    CHOSEONG[Math.floor((char.charCodeAt(0) - 0xac00) / 588)] ?? char,
  );
}

export function compactSearchText(value: string): string {
  return value.toLowerCase().replace(/[\s*·・_\-\[\]()]/g, "");
}

function isChoseongQuery(value: string): boolean {
  return /^[ㄱ-ㅎ]+$/.test(value);
}

function isLatinQuery(value: string): boolean {
  return /^[a-zA-Z]+$/.test(value);
}

function composeHangul(jamo: string[]): string {
  let output = "";
  let cho = "";
  let jung = "";
  let jong = "";

  const flush = () => {
    if (cho && jung) {
      const choIndex = CHOSEONG.indexOf(cho);
      const jungIndex = JUNGSUNG.indexOf(jung);
      const jongIndex = JONGSUNG.indexOf(jong);
      if (choIndex >= 0 && jungIndex >= 0 && jongIndex >= 0) {
        output += String.fromCharCode(0xac00 + choIndex * 588 + jungIndex * 28 + jongIndex);
      } else {
        output += `${cho}${jung}${jong}`;
      }
    } else {
      output += `${cho}${jung}${jong}`;
    }
    cho = "";
    jung = "";
    jong = "";
  };

  for (const letter of jamo) {
    const isVowel = JUNGSUNG.includes(letter);
    if (!cho && !jung) {
      if (isVowel) output += letter;
      else cho = letter;
      continue;
    }
    if (cho && !jung) {
      if (isVowel) jung = letter;
      else {
        flush();
        cho = letter;
      }
      continue;
    }
    if (cho && jung && !jong) {
      if (isVowel) {
        const combined = COMPOUND_VOWELS[`${jung}${letter}`];
        if (combined) jung = combined;
        else {
          flush();
          output += letter;
        }
      } else if (JONGSUNG.includes(letter)) {
        jong = letter;
      } else {
        flush();
        cho = letter;
      }
      continue;
    }
    if (isVowel) {
      const split = SPLIT_FINALS[jong];
      if (split) {
        jong = split[0];
        flush();
        cho = split[1];
        jung = letter;
      } else {
        const nextCho = jong;
        jong = "";
        flush();
        cho = nextCho;
        jung = letter;
      }
      continue;
    }
    const combinedFinal = COMPOUND_FINALS[`${jong}${letter}`];
    if (combinedFinal) jong = combinedFinal;
    else {
      flush();
      cho = letter;
    }
  }
  flush();
  return output;
}

export function latinKeysToHangul(value: string): string | null {
  if (!isLatinQuery(value)) return null;
  const jamo = [...value].map((char) => KEYBOARD_JAMO[char] ?? "");
  if (jamo.some((item) => !item)) return null;
  const hangul = composeHangul(jamo);
  return /[가-힣]/.test(hangul) ? hangul : null;
}

// These aliases and phrases are static, so normalize their lookup once.
const synonymIndex = new Map<string, Set<string>>();
const queryGroups = [...SYNONYM_GROUPS, ...terms];
for (const group of queryGroups) {
  for (const key of new Set(group.map(compactSearchText))) {
    const variants = synonymIndex.get(key) ?? new Set<string>();
    for (const alias of group) {
      variants.add(alias.toLowerCase());
      variants.add(compactSearchText(alias));
    }
    synonymIndex.set(key, variants);
  }
}
const synonymPhrases = queryGroups.flatMap((group) => group.map((alias) => alias.toLowerCase()))
  .filter((alias) => alias.includes(" "))
  .sort((a, b) => b.length - a.length)
  .map((phrase) => [` ${phrase} `, ` ${compactSearchText(phrase)} `] as const);

function synonymVariants(token: string): string[] {
  const compact = compactSearchText(token);
  return [...new Set([token, compact, ...(synonymIndex.get(compact) ?? [])])].filter(Boolean);
}

function collapseSynonymPhrases(query: string): string {
  let next = ` ${query.toLowerCase()} `;
  for (const [phrase, replacement] of synonymPhrases) {
    next = next.replaceAll(phrase, replacement);
  }
  return next.trim();
}

export function searchTokens(query: string): string[] {
  return collapseSynonymPhrases(query.normalize("NFC").replace(/(^|\s)#(?=\S)/gu, "$1"))
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function latinBoundaryRegex(token: string): RegExp | null {
  if (!/^[\x00-\x7F]+$/.test(token)) return null;
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(token)}(?:$|[^a-z0-9])`, "i");
}

function hangulBoundaryRegex(alias: string): RegExp {
  return new RegExp(`(?:^|[^가-힣])${escapeRegex(alias)}(?:$|[^가-힣])`);
}

function documentCompact(document: SearchDocument): string {
  return document.compact ??= compactSearchText(document.text);
}

function documentChoseong(document: SearchDocument): string {
  return document.choseong ??= compactSearchText(toChoseong(document.text));
}

type SearchMatcher = (document: SearchDocument) => boolean;

function compileVariant(variant: string): SearchMatcher {
  if (!variant) return () => false;
  if (/^\d{4}$/.test(variant)) {
    const year = new RegExp(`(?:^|[^0-9])${variant}(?:$|[^0-9])`);
    return (document) => year.test(document.text);
  }
  const compact = compactSearchText(variant);
  if (/[a-z]/i.test(variant) && /^[a-z0-9]+$/i.test(compact)) {
    const boundary = latinBoundaryRegex(variant);
    const compactBoundary = latinBoundaryRegex(compact);
    return (document) =>
      Boolean(boundary?.test(document.text) || compactBoundary?.test(document.text)) ||
      (compact.length >= 5 && documentCompact(document).includes(compact));
  }
  if (/[가-힣]/.test(variant)) {
    const boundary = hangulBoundaryRegex(variant);
    return (document) =>
      boundary.test(document.text) ||
      (compact.length >= 4 && documentCompact(document).includes(compact));
  }
  if (variant === "イソ") return document => /イソ(?!ル)/u.test(document.text);
  const choseong = isChoseongQuery(compact);
  return (document) =>
    document.text.includes(variant) ||
    Boolean(compact && documentCompact(document).includes(compact)) ||
    (choseong && documentChoseong(document).includes(compact));
}

function compileToken(token: string): SearchMatcher {
  const variants = new Set(synonymVariants(token));
  const hangul = latinKeysToHangul(token);
  if (hangul) {
    for (const variant of synonymVariants(hangul.toLowerCase())) variants.add(variant);
    variants.add(hangul.toLowerCase());
  }
  if (isChoseongQuery(token)) variants.add(token);
  const matchers = [...variants].map(compileVariant);
  return (document) => matchers.some((matches) => matches(document));
}

const QUERY_CACHE_LIMIT = 64;
const queryCache = new Map<string, SearchMatcher>();

function compileQuery(query: string): SearchMatcher {
  const cached = queryCache.get(query);
  if (cached) return cached;
  const tokens = searchTokens(query).map(compileToken);
  const matcher: SearchMatcher = (document) => tokens.every((matches) => matches(document));
  // Bound retained user-entered queries, without truncating what can be searched.
  if (query.length <= 512) {
    if (queryCache.size >= QUERY_CACHE_LIMIT) {
      const oldest = queryCache.keys().next().value;
      if (oldest !== undefined) queryCache.delete(oldest);
    }
    queryCache.set(query, matcher);
  }
  return matcher;
}

export function tokenMatchesHaystack(haystack: string, token: string): boolean {
  return compileToken(token)({ text: haystack });
}

export function matchesHaystack(haystack: string, query: string): boolean {
  if (!query.trim()) return true;
  return compileQuery(query)({ text: haystack });
}

type AliasMatcher = (text: string, lower: string, compact: () => string) => boolean;

function compileAlias(alias: string): AliasMatcher {
  const needle = alias.toLowerCase();
  if (/^[a-z0-9 *]+$/i.test(alias)) {
    const boundary = latinBoundaryRegex(needle);
    return (_text, lower) => Boolean(boundary?.test(lower));
  }
  if (/[가-힣]/.test(alias)) {
    const boundary = hangulBoundaryRegex(alias);
    const lowerBoundary = hangulBoundaryRegex(needle);
    const compactAlias = compactSearchText(alias);
    return (text, _lower, compact) =>
      boundary.test(text) || lowerBoundary.test(text) ||
      (compactAlias.length >= 4 && compact().includes(compactAlias));
  }
  const compactAlias = compactSearchText(needle);
  return (_text, lower, compact) => lower.includes(needle) || compact().includes(compactAlias);
}

const aliasMatchers = SYNONYM_GROUPS.map((group) => ({
  group,
  matches: group.map(compileAlias),
}));

function collectAliases(text: string): string[] {
  const extra: string[] = [];
  const lower = text.toLowerCase();
  let compactText: string | undefined;
  const compact = () => (compactText ??= compactSearchText(lower));
  for (const { group, matches } of aliasMatchers) {
    if (matches.some((match) => match(text, lower, compact))) extra.push(...group);
  }
  return extra;
}

function memberAliasList(memberField: string | null): string[] {
  if (!memberField) return [];
  return memberField
    .split(/[,/·]/)
    .map((name) => name.trim())
    .flatMap((name) => MEMBER_ALIASES[name] ?? [name]);
}

export function displayEraTag(tag: string): string {
  if (tag === "프리데뷔" || tag === "데뷔 전" || tag === "데뷔전" || /^pre-?debut$/i.test(tag)) return "Pre-Debut";
  return tag;
}

export function eraPlaylistLabel(playlist: string): string {
  const labels: Record<string, string> = {
    "안유진(IZ*ONE)": "안유진(IZ*ONE)",
    "장원영(IZ*ONE)": "장원영(IZ*ONE)",
    "가을(데뷔 전)": "가을 · Pre-Debut",
    "레이(데뷔 전)": "레이 · Pre-Debut",
    "리즈(데뷔 전)": "리즈 · Pre-Debut",
    "이서(데뷔 전)": "이서 · Pre-Debut",
  };
  return labels[playlist] ?? displayEraTag(playlist);
}

function sameList(left: string[], right: string[] | null | undefined): boolean {
  return left.length === (right?.length ?? 0) && left.every((value, index) => value === right?.[index]);
}

function searchHaystack(video: SearchableVideo, extras: string[]): string {
  const cached = haystackCache.get(video);
  if (cached &&
    cached.title === video.title && cached.date === video.date &&
    cached.member === video.member && cached.group === video.group &&
    cached.description === video.description && cached.category === video.category &&
    sameList(cached.eraTags, video.era_tags) && sameList(cached.playlists, video.playlists) &&
    sameList(cached.extras, extras)) {
    return cached.haystack;
  }

  const date = video.date ?? "";
  const compactDate = date.replaceAll("-", "");
  const year = date.slice(0, 4);
  const eraTags = video.era_tags ?? [];
  const playlists = video.playlists ?? [];
  const description = (video.description ?? "").replace(/https?:\/\/\S+/gi, " ");
  const sourceText = [video.title, description, video.member ?? "", video.group ?? "", video.category ?? "", ...eraTags, ...playlists, ...extras].join(" | ");
  const aliases = [
    ...memberAliasList(video.member),
    ...(video.group ? GROUP_ALIASES[video.group] ?? [video.group] : []),
    ...collectAliases(sourceText),
    ...eraTags.map(displayEraTag),
    ...playlists.map(eraPlaylistLabel),
    ...(video.category === "따라해볼레이" ? ["따볼레", "Follow REI", "FollowREI"] : []),
    ...(video.category === "가을의 온도" ? ["GAEULMOOD", "GAEUL MOOD"] : []),
    ...playlists.flatMap((name) =>
      name === "가을(데뷔 전)"
        ? ["Gaeul · Pre-debut"]
        : name === "레이(데뷔 전)"
          ? ["Rei · Pre-debut"]
          : name === "리즈(데뷔 전)"
            ? ["Liz · Pre-debut"]
            : name === "이서(데뷔 전)"
              ? ["Leeseo · Pre-debut"]
              : [],
    ),
  ];
  const inPast = playlists.some((name) => name.includes("IZ*ONE") || name.includes("데뷔 전"));
  const live = /Berriz Live/i.test(video.title) || !video.category;
  const localizedTags = new Set<string>();
  for (const tag of description.match(/#[\p{L}\p{N}_-]+/gu) ?? []) {
    if (!/[가-힣]/.test(tag)) continue;
    for (const lang of ["en", "ja"]) {
      const label = localTag(tag, lang);
      if (label !== tag) localizedTags.add(label);
    }
  }
  const haystack = [
    ...localizedTags,
    sourceText,
    ...["en", "ja"].map(lang => localTitle(video.title, lang, live)).filter(t => t !== video.title),
    date,
    compactDate,
    compactDate.slice(2),
    year,
    `${video.group ?? ""} 라이브`,
    ...aliases,
    ...(eraTags.includes("IZ*ONE") || playlists.some((name) => name.includes("IZ*ONE"))
      ? ["IZONE", "아이즈원", "IZ*ONE", "アイズワン"]
      : []),
    ...(eraTags.includes("데뷔 전") || eraTags.includes("프리데뷔") || playlists.some((name) => name.includes("데뷔 전"))
      ? ["Pre-Debut", "Pre-debut", "프리데뷔", "데뷔 전", "데뷔전"]
      : []),
    ...(inPast ? ["과거"] : []),
  ]
    .join(" | ")
    .toLowerCase();
  haystackCache.set(video, {
    title: video.title,
    date: video.date,
    member: video.member,
    group: video.group,
    description: video.description,
    category: video.category,
    eraTags: [...eraTags],
    playlists: [...playlists],
    extras: [...extras],
    haystack,
  });
  return haystack;
}

export function buildSearchHaystack(video: SearchableVideo, extras: string[] = []): string {
  return searchHaystack(video, extras);
}

export function matchesVideoQuery(video: SearchableVideo, query: string, extras: string[] = []): boolean {
  if (!query.trim()) return true;
  // Keep compact/initials text temporary; retaining both copies for every
  // video would grow the heap during a long mobile search session.
  return compileQuery(query)({ text: searchHaystack(video, extras) });
}
