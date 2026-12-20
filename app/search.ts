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

const haystackCache = new Map<string, string>();

export function toChoseong(value: string): string {
  return [...value]
    .map((char) => {
      const code = char.charCodeAt(0) - 0xac00;
      if (code < 0 || code > 11171) return char;
      return CHOSEONG[Math.floor(code / 588)] ?? char;
    })
    .join("");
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

function synonymVariants(token: string): string[] {
  const compact = compactSearchText(token);
  const variants = new Set<string>([token, compact]);
  for (const group of SYNONYM_GROUPS) {
    const matched = group.some((alias) => compactSearchText(alias) === compact || alias.toLowerCase() === token);
    if (!matched) continue;
    for (const alias of group) {
      variants.add(alias.toLowerCase());
      variants.add(compactSearchText(alias));
    }
  }
  return [...variants].filter(Boolean);
}

function collapseSynonymPhrases(query: string): string {
  let next = ` ${query.toLowerCase()} `;
  const phrases = SYNONYM_GROUPS.flatMap((group) => group.map((alias) => alias.toLowerCase()))
    .filter((alias) => alias.includes(" "))
    .sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    next = next.replaceAll(` ${phrase} `, ` ${compactSearchText(phrase)} `);
  }
  return next.trim();
}

export function searchTokens(query: string): string[] {
  return collapseSynonymPhrases(query)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function latinBoundaryMatch(haystack: string, token: string): boolean {
  if (!/^[\x00-\x7F]+$/.test(token)) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(haystack);
}

function isLatinToken(value: string): boolean {
  return /[a-z]/i.test(value) && /^[a-z0-9]+$/i.test(compactSearchText(value));
}

function variantMatchesHaystack(haystack: string, variant: string): boolean {
  if (!variant) return false;
  if (/^\d{4}$/.test(variant)) {
    return new RegExp(`(?:^|[^0-9])${variant}(?:$|[^0-9])`).test(haystack);
  }
  const compactHaystack = compactSearchText(haystack);
  const compactVariant = compactSearchText(variant);
  if (isLatinToken(variant)) {
    if (latinBoundaryMatch(haystack, variant) || latinBoundaryMatch(haystack, compactVariant)) return true;
    return compactVariant.length >= 5 && compactHaystack.includes(compactVariant);
  }
  if (/[가-힣]/.test(variant)) {
    if (hangulBoundaryMatch(haystack, variant)) return true;
    return compactVariant.length >= 4 && compactHaystack.includes(compactVariant);
  }
  if (haystack.includes(variant)) return true;
  if (compactVariant && compactHaystack.includes(compactVariant)) return true;
  if (isChoseongQuery(compactVariant)) {
    return compactSearchText(toChoseong(haystack)).includes(compactVariant);
  }
  return false;
}

export function tokenMatchesHaystack(haystack: string, token: string): boolean {
  const variants = new Set(synonymVariants(token));
  const hangul = latinKeysToHangul(token);
  if (hangul) {
    for (const variant of synonymVariants(hangul.toLowerCase())) variants.add(variant);
    variants.add(hangul.toLowerCase());
  }
  if (isChoseongQuery(token)) variants.add(token);
  return [...variants].some((variant) => variantMatchesHaystack(haystack, variant));
}

export function matchesHaystack(haystack: string, query: string): boolean {
  if (!query.trim()) return true;
  return searchTokens(query).every((token) => tokenMatchesHaystack(haystack, token));
}

function hangulBoundaryMatch(text: string, alias: string): boolean {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^가-힣])${escaped}(?:$|[^가-힣])`).test(text);
}

function textHasAlias(text: string, alias: string): boolean {
  const lower = text.toLowerCase();
  const needle = alias.toLowerCase();
  if (/^[a-z0-9 *]+$/i.test(alias)) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("\\ ", "\\s+");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(lower);
  }
  if (/[가-힣]/.test(alias)) {
    if (hangulBoundaryMatch(text, alias) || hangulBoundaryMatch(text, needle)) return true;
    const compactAlias = compactSearchText(alias);
    return compactAlias.length >= 4 && compactSearchText(text).includes(compactAlias);
  }
  return lower.includes(needle) || compactSearchText(lower).includes(compactSearchText(needle));
}

function collectAliases(text: string): string[] {
  const extra: string[] = [];
  for (const group of SYNONYM_GROUPS) {
    if (group.some((alias) => textHasAlias(text, alias))) extra.push(...group);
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

export function buildSearchHaystack(
  video: SearchableVideo,
  extras: string[] = [],
): string {
  const cacheKey = `${video.video_id}|${video.title}|${video.member ?? ""}|${video.date ?? ""}|${extras.join(",")}`;
  const cached = haystackCache.get(cacheKey);
  if (cached) return cached;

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
  const haystack = [
    sourceText,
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
  haystackCache.set(cacheKey, haystack);
  return haystack;
}

export function matchesVideoQuery(video: SearchableVideo, query: string, extras: string[] = []): boolean {
  if (!query.trim()) return true;
  return matchesHaystack(buildSearchHaystack(video, extras), query);
}
