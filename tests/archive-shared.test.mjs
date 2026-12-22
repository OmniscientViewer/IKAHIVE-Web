import test from "node:test";
import assert from "node:assert/strict";
import { CONTENT_BUCKETS, MOBILE_BUCKETS, SHORTS_BUCKETS, SHORTS_BUCKET_FROM_LABEL, BUCKET_FROM_LABEL, YOUTUBE_LIVE_BUCKETS, BERRIZ_LIVE_BUCKETS } from "../app/archive-taxonomy.ts";
import { IVE_MEMBERS, KIIIKIII_MEMBERS } from "../app/archive-types.ts";
import { memberNames, signatureColor, formatDate, formatDuration, normalizeArchiveDate, compareArchiveDates, inferArchiveKeywords } from "../app/archive-format.ts";

test("shared roster order preserves both group panels", () => {
  assert.deepEqual(IVE_MEMBERS, ["가을", "안유진", "장원영", "레이", "리즈", "이서"]);
  assert.deepEqual(KIIIKIII_MEMBERS, ["이솔", "지유", "수이", "하음", "키야"]);
});
test("PC and mobile content categories preserve IDs, labels and ordering", () => {
  assert.deepEqual(CONTENT_BUCKETS.map(({id,label})=>[id,label]), [
    ["all","All"],["mv","M/V"],["stage","Stage"],["cover","Cover"],["concert","Concert"],
    ["original","Original Contents"],["variety","Variety"],["official","Official"],["past","과거"],
  ]);
  assert.deepEqual(MOBILE_BUCKETS.map(({id})=>id), ["mv","stage","cover","concert","original","variety","official"]);
  assert.equal(BUCKET_FROM_LABEL["Original contents"], "original");
  assert.equal(BUCKET_FROM_LABEL["Original Contents"], "original");
  assert.equal(BUCKET_FROM_LABEL.MV, "mv");
});
test("shorts and live categories retain existing labels", () => {
  assert.deepEqual(SHORTS_BUCKETS.map(({id,label})=>[id,label]), [
    ["all","All"],["official","Official / Challenge"],["stage","Stage"],["variety","Variety"],["behind","Behind / Teaser"],
  ]);
  assert.equal(SHORTS_BUCKET_FROM_LABEL["Official / challenge"], "official");
  assert.equal(SHORTS_BUCKET_FROM_LABEL["Behind / teaser"], "behind");
  assert.deepEqual(YOUTUBE_LIVE_BUCKETS.map(({id,label})=>[id,label]), [["all","All"],["event","Comeback / Event"],["behind","Behind / Stage"],["talk","Talk / Daily"]]);
  assert.deepEqual(BERRIZ_LIVE_BUCKETS.map(({id,label})=>[id,label]), [["all","All"],["solo","Solo"],["unit","Unit / Group"],["voice","Voice Only"]]);
});
test("shared signature colors retain original palette and fallback", () => {
  const names = ["IVE","KiiiKiii",...IVE_MEMBERS,...KIIIKIII_MEMBERS];
  assert.deepEqual(names.map(signatureColor), ["#38BDF8","#F472B6","#3B82F6","#10B981","#EF4444","#C084FC","#F97316","#FACC15","#10B981","#EF4444","#FACC15","#F97316","#A855F7"]);
  assert.equal(signatureColor("unknown"), "#A1A1AA");
});
test("shared member, date and duration presentation keeps original values", () => {
  assert.deepEqual(memberNames({member:"안유진 / 장원영·리즈, 레이|이서 & 가을"}), ["안유진","장원영","리즈","레이","이서","가을"]);
  assert.deepEqual(memberNames({member:null}), []);
  assert.equal(formatDate("2026-12-22"), "2026.12.22");
  assert.equal(formatDate(null), "날짜 미상");
  assert.equal(formatDate("2026-02-30"), "날짜 미상");
  assert.equal(formatDate(null, "미정"), "미정");
  assert.equal(normalizeArchiveDate(null, "260726 생일 라이브"), "2026-07-26");
  assert.equal(normalizeArchiveDate(null, "26.07.26 생일 라이브"), "2026-07-26");
  assert.equal(normalizeArchiveDate(null, "2025.02.03 활동"), "2025-02-03");
  assert.equal(normalizeArchiveDate("bad-date", "2025-02-03 활동"), "2025-02-03");
  assert.equal(normalizeArchiveDate(null, "260230 잘못된 날짜", "2025-02-03T13:00:00Z"), "2025-02-03");
  assert.equal(normalizeArchiveDate(null, "제목에 날짜 없음", "2025-02-03T13:00:00Z"), "2025-02-03");
  assert.equal(normalizeArchiveDate(null, "제목에 날짜 없음"), "날짜 미상");
  assert.equal(compareArchiveDates("날짜 미상", "2025-01-01"), 1);
  assert.equal(compareArchiveDates(null, "2025-01-01", true), 1);
  assert.equal(compareArchiveDates("2025-02-01", "2025-01-01", true), 2678400000);
  assert.equal(formatDuration(3695.9), "1:01:35");
  assert.equal(formatDuration(65), "1:05");
  assert.equal(formatDuration(-1), "0:00");
  assert.equal(formatDuration(null), null);
  assert.equal(formatDuration(NaN), null);
});

test("archive keyword inference fills aliases and content types without exposing the own channel", () => {
  assert.deepEqual(inferArchiveKeywords({
    title: "유진 KiiiKiii Berriz Live Shorts",
    description: "Behind the scenes and 전지적시청자의시점",
  }), {
    group: "KiiiKiii",
    members: ["안유진"],
    categories: ["Berriz", "Live", "Shorts", "Behind"],
  });
  assert.deepEqual(inferArchiveKeywords({ title: "IVE 직캠", shorts: true }).categories, ["직캠", "Shorts"]);
});
