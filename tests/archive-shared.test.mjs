import test from "node:test";
import assert from "node:assert/strict";
import { CONTENT_BUCKETS, MOBILE_BUCKETS, SHORTS_BUCKETS, SHORTS_BUCKET_FROM_LABEL, BUCKET_FROM_LABEL, YOUTUBE_LIVE_BUCKETS, BERRIZ_LIVE_BUCKETS } from "../app/archive-taxonomy.ts";
import { IVE_MEMBERS, KIIIKIII_MEMBERS } from "../app/archive-types.ts";
import { memberNames, signatureColor, formatDate, formatDuration } from "../app/archive-format.ts";

test("shared roster order preserves both group panels", () => {
  assert.deepEqual(IVE_MEMBERS, ["가을", "안유진", "장원영", "레이", "리즈", "이서"]);
  assert.deepEqual(KIIIKIII_MEMBERS, ["이솔", "지유", "수이", "하음", "키야"]);
});
test("PC and mobile content categories are one English list", () => {
  assert.deepEqual(CONTENT_BUCKETS.map(({id,label})=>[id,label]), [
    ["all","All"],["stage","Stage"],["original","Original Contents"],
    ["variety","Variety"],["mv","MV"],["cover","Cover"],
  ]);
  assert.deepEqual(MOBILE_BUCKETS.map(({id})=>id), ["stage","original","variety","mv","cover"]);
  assert.equal(BUCKET_FROM_LABEL["Original contents"], "original");
  assert.equal(BUCKET_FROM_LABEL["Original Contents"], "original");
  assert.equal(BUCKET_FROM_LABEL.MV, "mv");
});
test("retired labels resolve instead of breaking an old snapshot", () => {
  assert.equal(BUCKET_FROM_LABEL.Concert, "stage");
  assert.equal(BUCKET_FROM_LABEL.Performance, "stage");
  assert.equal(BUCKET_FROM_LABEL["Music Show"], "stage");
  assert.equal(BUCKET_FROM_LABEL.Review, "review");
  assert.equal(BUCKET_FROM_LABEL.Official, undefined);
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
  assert.equal(formatDate(null), "날짜 없음");
  assert.equal(formatDate(null, "미정"), "미정");
  assert.equal(formatDuration(3695.9), "1:01:35");
  assert.equal(formatDuration(65), "1:05");
  assert.equal(formatDuration(-1), null); // invalid data hides the badge instead of showing 0:00
  assert.equal(formatDuration(null), null);
  assert.equal(formatDuration(NaN), null);
});
