import { terms, livePhrases, titlePhrases } from "./content-terms.mjs";

const key = s => s.normalize("NFC").toLowerCase();
const compact = s => key(s).replace(/[ _·-]/g, "");
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const aliases = new Map();
const chips = new Map();
for (const row of terms) {
  for (const alias of row) {
    if (!chips.has(compact(alias))) chips.set(compact(alias), row);
    // Keep official English titles and English artist spellings in prose.
    if (/[가-힣]/.test(alias)) aliases.set(key(alias), row);
  }
}
// Song aliases apply to standalone tags only. Never rewrite a quoted song.
for (const [ko, name] of [["해야","HEYA"], ["일레븐","ELEVEN"], ["댄싱얼론","DANCING ALONE"], ["배디","Baddie"], ["아이엠","I AM"], ["애프터라이크","After LIKE"], ["러브다이브","LOVE DIVE"]]) {
  chips.set(ko, [ko, name, name]);
}
const live = new Map(livePhrases.map(row => [key(row[0]), row]));
function pattern(keys) {
  return new RegExp([...keys].sort((a,b) => b.length - a.length).map(escape).join("|"), "giu");
}
const titles = new Map(titlePhrases.map(row => [key(row[0]), row]));
const titlePattern = pattern(titles.keys());
const livePattern = pattern(live.keys());
const termPattern = pattern(aliases.keys());
const hangul = /[가-힣]/;

const pick = (row, lang) => row[lang === "ja" ? 2 : 1];

function ordinal(n, lang) {
  if (lang === "ja") return "第" + n + "回";
  const suffix = /1[123]$/.test(n) ? "th" : ["th","st","nd","rd"][Number(n) % 10] || "th";
  return n + suffix;
}

export function localTag(raw, lang) {
  if (lang === "ko") return raw;
  const prefix = raw.startsWith("#") ? "#" : "";
  const body = raw.slice(prefix.length);
  const core = body.match(/^([\p{L}\p{N}_-]+)([^\p{L}\p{N}_-]+)$/u);
  if (core) return prefix + localTag(core[1], lang) + core[2];
  const festival = body.match(/^(20\d\d)?(SBS|MBC|KBS)?(가요대전|가요대제전|가요대축제)(썸머|Summer|\d+th)?$/i);
  if (festival && (festival[1] || festival[2] || festival[4])) {
    const [, year = "", station = "", show, suffix = ""] = festival;
    return prefix + year + station + localTag(show, lang) + (suffix === "썸머" ? localTag(suffix, lang) : suffix);
  }
  const award = body.match(/^제(\d+)회골든디스크어워즈$/);
  if (award) return prefix + ordinal(award[1], lang) + localTag("골든디스크어워즈", lang);
  const decorated = body.match(/^(SBS|MBC|KBS|20[0-9]{2})?([가-힣]+)([48]K|썸머)?$/i);
  if (decorated && (decorated[1] || decorated[3])) {
    const match = chips.get(compact(decorated[2]));
    if (match) return prefix + (decorated[1] || "") + pick(match, lang).replace(/[^\p{L}\p{N}_-]+/gu, "") + (decorated[3] || "");
  }
  const row = chips.get(compact(body));
  if (row) return prefix + pick(row, lang).replace(/[^\p{L}\p{N}_-]+/gu, "");
  return prefix + body.split("_").map(part => {
    const match = chips.get(compact(part));
    return match ? pick(match, lang).replace(/[^\p{L}\p{N}_-]+/gu, "") : part;
  }).join("_");
}

/** @returns {Array<{source:string, text:string}>} */
export function translatedTags(tags, lang) {
  const seen = new Set();
  const result = [];
  for (const source of tags) {
    const text = localTag(source, lang);
    const id = key(text);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push({source, text});
  }
  return result;
}

export function localKeyword(raw, lang) {
  if (lang === "ko") return raw;
  const row = chips.get(compact(raw));
  if (row) return pick(row, lang);
  return localTitle(raw, lang, false);
}

// Translate known phrases at whole-word boundaries. Do not turn 레이저 into
// Rei저, or 라이브 into a match for 아이브. Protect quotes, URLs and handles.
export function localTitle(raw, lang, isLive = false) {
  if (!raw || lang === "ko") return raw;
  let s = raw.normalize("NFC");

  if (isLive) {
    s = s.replace(livePattern, (word, i, value) => {
      if (hangul.test(value[i-1] || "") || hangul.test(value[i+word.length] || "")) return word;
      return pick(live.get(key(word)), lang);
    });
  }
  const parts = s.split(/(https?:\/\/\S+|@[\w.-]+|#[\p{L}\p{N}_-]+|‘[^’]+’|'[^']+'|"[^"]+"|“[^”]+”)/gu);
  return parts.map((part, index) => {
    if (index % 2) return part.startsWith("#") ? localTag(part, lang) : part;
    let value = part.replace(titlePattern, (word, i, text) => {
      if (hangul.test(text[i-1] || "") || hangul.test(text[i+word.length] || "")) return word;
      return pick(titles.get(key(word)), lang);
    });
    value = value.replace(/\b(IVE|KiiiKiii)\s*\((아이브(?: アイヴ)?|키키(?: キキ)?)\)/gi,
      (all, artist, ko) => key(artist) === (ko.startsWith("아이브") ? "ive" : "kiiikiii") ? artist : all);
    value = value.replace(/(?<![가-힣])(아이브|키키|안유진|장원영|이서|가을|레이|리즈|수이|이솔|키야|지유|하음)의(?=\s)/g,
      (_, name) => pick(aliases.get(name), lang) + (lang === "ja" ? "の" : "’s"));
    value = value
      .replace(/(IVE|KiiiKiii)의(?=\s)/gi, lang === "ja" ? "$1の" : "$1’s")
      .replace(/(IVE|KiiiKiii) 편(?![가-힣])/gi, lang === "ja" ? "$1編" : "$1 Special")
      .replace(/제(\d+)회/g, (_, n) => ordinal(n, lang))
      .replace(/(\d+)(회|화|편|탄)(?![가-힣])/g, (_, n, unit) =>
        lang === "ja" ? "第" + n + (unit === "회" ? "回" : "話") : (/편|탄/.test(unit) ? "Part " : "Ep. ") + n)
      .replace(/(\d+)월\s*호/g, (_, n) => lang === "ja" ? n + "月号" : "Issue " + n)
      .replace(/(\d+)월(?=\s|$)/g, (all, n) => {
        const month = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[Number(n)-1];
        return month ? lang === "ja" ? n + "月" : month : all;
      })
      .replace(/(\d+)주\s*차/g, (_, n) => lang === "ja" ? n + "週目" : "Week " + n)
      .replace(/(?<![가-힣])해야\s*\(HEYA\)/gi, "HEYA")
      .replace(/(IVE\s*[-–]?\s*)해야(?=[♪ ,]|$)/gi, "$1HEYA");
    value = value.replace(termPattern, (word, i, text) => {
      if (hangul.test(text[i-1] || "") || hangul.test(text[i+word.length] || "")) return word;
      return pick(aliases.get(key(word)), lang);
    });
    if (lang === "ja") value = value.replace(/\b(Music Shows?|Variety Shows|Radio Shows|Event Shows|Fullcam|Facecam|Fancam|Interview|Behind The Scenes|Pre-Debut|Choreography)\b/gi,
      text => chips.get(compact(text))?.[2] ?? text);
    return value.replace(/\b(After LIKE|ELEVEN|Baddie|I AM|LOVE DIVE|Kitsch|ILLIT|Into the New World)\s*\(\1\)/gi, "$1").replace(/\b(IVE|KiiiKiii|IZ\*ONE)\s+\1\b/gi,"$1");
  }).join("");
}

export function needsTranslation(text) {
  return hangul.test(text.replace(/https?:\/\/\S+|‘[^’]+’|'[^']+'|"[^"]+"|“[^”]+”/gu, ""));
}

// Protect the parts of the label that must never be rewritten by the model.
// Reassemble in source order even if a translator normalizes whitespace.
export async function translateRemainder(value, translate) {
  const pieces = value.split(/(https?:\/\/\S+|@[\w.-]+|#[\p{L}\p{N}_-]+|‘[^’]+’|'[^']+'|"[^"]+"|“[^”]+”|[A-Za-z0-9]+(?:[.:-][A-Za-z0-9]+)*|\p{Extended_Pictographic})/gu);
  for (let i = 0; i < pieces.length; i += 2) {
    const original = pieces[i].trim();
    if (!hangul.test(original)) continue;
    const translated = (await translate(original)).trim();
    if (translated) pieces[i] = pieces[i].replace(original, () => translated);
  }
  return pieces.join("");
}
