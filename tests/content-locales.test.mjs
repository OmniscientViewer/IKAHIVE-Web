import { test } from "node:test";
import assert from "node:assert/strict";
import { localTitle, localKeyword, translatedTags, translateRemainder } from "../app/content-locales.mjs";
import { matchesVideoQuery } from "../app/search.ts";

test("Korean originals and English translations stay unchanged for unsupported Japanese", () => {
  const raw = "장원영 뮤직뱅크 출근길";
  assert.equal(localTitle(raw,"ko"), raw);
  assert.equal(localTitle(raw,"en"), "Wonyoung Music Bank Arrival");
  assert.equal(localTitle(raw,"ja"), raw);
  const quoted = "레이저 '해야' https://example.org/#아이브 @IVE";
  assert.equal(localTitle(quoted,"en"), quoted);
  assert.equal(localKeyword("가을 · Pre-Debut","en"), "Gaeul · Pre-Debut");
  assert.equal(localKeyword("가을 · Pre-Debut","ja"), "가을 · Pre-Debut");
  assert.equal(localKeyword("키키팡팡","en"), "KiiiKiii Pang Pang");
});

test("live titles preserve dates, emojis, and attribution", () => {
  const live = "261224 메리크리스마스❤️ || 가을 Berriz Live";
  assert.equal(localTitle(live,"en",true), "261224 Merry Christmas❤️ || Gaeul Berriz Live");
  assert.equal(localTitle("연습실 라이브".normalize("NFD"),"en",true), "Practice room live");
  assert.equal(localTitle("오늘 저녁은 리즈랑 치킨먹자🍗","en",true), "Let’s have chicken with Liz tonight🍗");
});

test("deduplicate localized chips while keeping original tags", () => {
  const raw = Object.freeze(["#아이브","#IVE","#장원영","#뮤직뱅크","#미등록"]);
  assert.deepEqual(translatedTags(raw,"en").map(t=>t.text), ["#IVE","#Wonyoung","#MusicBank","#미등록"]);
  assert.deepEqual(translatedTags(raw,"ja").map(t=>t.text), raw);
  assert.deepEqual(translatedTags(raw,"ko").map(t=>t.text), raw);
});

test("English hashtag queries and short member forms agree", () => {
  const record = Object.freeze({title:"장원영 뮤직뱅크 출근길",member:"장원영",group:"IVE",video_id:"sample"});
  for (const query of ["#원영","Wonyoung","Jang Wonyoung","뮤직뱅크","Music Bank","#Arrival"])
    assert.equal(matchesVideoQuery(record,query), true, query);
  assert.equal(matchesVideoQuery({title:"이솔",member:"이솔",group:"KiiiKiii"},"Leesol"), true);
});

test("only unresolved Korean prose goes to the local translator", async()=>{
  const seen = [];
  const text = await translateRemainder("IVE '해야' 반가워 💕 #IVE 240101", async word => {seen.push(word);return "Hello";});
  assert.deepEqual(seen,["반가워"]);
  assert.equal(text,"IVE '해야' Hello 💕 #IVE 240101");
});

test("festival editions, episode numbers and song titles keep their context", () => {
  assert.equal(localTitle("제41회 골든디스크어워즈","en"),"41st Golden Disc Awards");
  assert.equal(localTitle("제12회 골든디스크어워즈","en"),"12th Golden Disc Awards");
  assert.equal(localTitle("주간아이돌 540회","en"),"Weekly Idol Ep. 540");
  assert.equal(localTitle("IVE - 해야 (HEYA)","en"),"IVE - HEYA");
  assert.equal(localTitle("공부를 해야 한다","en"),"공부를 해야 한다");
  assert.equal(localTitle("애프터 라이크 (After LIKE)","en"),"After LIKE");
});

test("translated festival tags work in descriptions and queries", () => {
  const tag = "#2025SBS가요대전썸머";
  const video = {title:"Test", description:tag};
  assert.equal(translatedTags([tag],"en")[0].text, "#2025SBSGayoDaejeonSummer");
  assert.ok(matchesVideoQuery(video,"#2025SBSGayoDaejeonSummer"));
  assert.ok(matchesVideoQuery(video,tag));
});

test("reviewed phrases work without a browser translator and preserve dates and hashtags", () => {
  const source = "2026 KiiiKiii 로부터 온 편지 💌 #키키";
  assert.equal(localTitle(source,"en"),"2026 A letter from KiiiKiii 💌 #KiiiKiii");
  assert.equal(localTitle(source,"ja"),source);
  assert.equal(localTitle(source,"ko"),source);
});

test("expanded archive glossary localizes compound tags and awards in English",()=>{
 const raw="#뮤직뱅크출근길";assert.equal(translatedTags([raw],"en")[0].text,"#MusicBankArrival");assert.equal(translatedTags([raw],"ko")[0].text,raw);
 assert.equal(localTitle("베스트 여자 그룹","en"),"Best Female Group");
});

test("sentence-level titles preserve original identifiers", () => {
  const a = "숨 참고 PUBG #IVE #아이브";
  assert.equal(localTitle(a, "en"), "Hold your breath PUBG #IVE #IVE");
  assert.equal(localTitle(a, "ko"), a);
  const b = "가을이가 자주 쓰는 주방용품";
  assert.equal(localTitle(b, "en"), "Kitchen items Gaeul often uses");
  const c = "카메라 동선 모니터본 전달의 건 #404_NewEra";
  assert.equal(localTitle(c, "en"), "Sharing the camera blocking reference footage #404_NewEra");
  assert.equal(localTitle("레이저 '해야' @IVE https://example.org/아이브", "en"), "레이저 '해야' @IVE https://example.org/아이브");
  assert.equal(localKeyword("뮤직뱅크 인 리스본","en"), "Music Bank in Lisbon");
});

test("bare award names localize in English",()=>{
 for (const [source,en] of [
  ["베스트 글로벌 K-pop 스타","Best Global K-pop Star"],
  ["베스트 송 TOP10","Best Song TOP10"],
  ["글로벌 트렌드 송","Global Trend Song"],
  ["그랜드 송","Grand Song"],
  ["사운드 오브 더 이어","Sound of the Year"],
  ["더 플래티넘","The Platinum"],
  ["핫 트렌드","Hot Trend"],
 ]) assert.equal(localTitle(source,"en"),en);
});
