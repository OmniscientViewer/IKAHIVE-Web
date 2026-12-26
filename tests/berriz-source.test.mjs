import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFileSync(path.join(root, file), "utf8");
const loadJson = file => JSON.parse(read(file));

const OPERATOR_ID = "UCrc2h8rVQ8reval5l8bYzcw";
const OPERATOR_NAME = "전지적시청자의시점";
const REUPLOAD = {
  video_id: "zzzzzzzzzzz",
  title: "241224 메리크리스마스❤️ || 가을 Berriz Live",
  channel: "KiiiKiiiD",
  category: "Variety",
  date: "2026-12-24",
};

function tsHooks() {
  return registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith("./") && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes("/app/")) {
        return nextResolve(`${specifier}.ts`, context);
      }
      return nextResolve(specifier, context);
    },
  });
}

const guardHooks = tsHooks();
const { isBlockedBerrizRow, isForeignBerrizRow, isOperatorChannel, isBerrizTitle, isUnverifiedBerrizRow, isBlockedBubbleLiveRow, BLOCKED_COMMUNITY_LIVE_IDS } =
  await import("../app/berriz-source.ts");
guardHooks.deregister();

test("only the operator channel id is accepted", () => {
  assert.equal(isOperatorChannel(OPERATOR_ID), true);
  assert.equal(isOperatorChannel(undefined, OPERATOR_NAME), true);
  assert.equal(isOperatorChannel(undefined, "@omniscient_viewpoint"), true);
  assert.equal(isOperatorChannel("UCaHwGJXFb28TekZMf7iFg5Q", OPERATOR_NAME), false,
    "a foreign id wins over a name that claims otherwise");
  for (const channel of ["KiiiKiiiD", "키키디", "some fan channel", "", undefined]) {
    assert.equal(isOperatorChannel(undefined, channel), false, String(channel));
  }
});

test("the guard rejects a KiiiKiiiD re-upload and keeps operator episodes", () => {
  assert.equal(isForeignBerrizRow(REUPLOAD), true);
  assert.equal(isForeignBerrizRow({ ...REUPLOAD, category: "IVE SPECIAL CLIP" }), true);
  assert.equal(isForeignBerrizRow({ title: "베리즈 라이브 풀버전", channel: "KiiiKiiiD" }), true);
  assert.equal(isForeignBerrizRow({ title: "261224 이브 || 수이 Berriz Live", channel: OPERATOR_NAME }), false);
  assert.equal(isForeignBerrizRow({ title: "261224 이브 || 수이 Berriz Live", channel_id: OPERATOR_ID }), false);
  assert.equal(
    isForeignBerrizRow({ ...REUPLOAD, channel: OPERATOR_NAME, channel_id: "UCaHwGJXFb28TekZMf7iFg5Q" }),
    true,
    "a foreign id cannot hide behind the operator name",
  );
});

test("a Berriz row whose source is not established is refused too", () => {
  assert.equal(isUnverifiedBerrizRow({ title: "260101 || 가을 Berriz Live" }), true);
  assert.equal(isForeignBerrizRow({ title: "260101 || 가을 Berriz Live" }), false);
  assert.equal(isBlockedBerrizRow({ title: "260101 || 가을 Berriz Live" }), true);
  assert.equal(isBlockedBerrizRow({ title: "260101 || 가을 Berriz Live", channel: OPERATOR_NAME }), false);
  assert.equal(isBlockedBerrizRow({ title: "260101 || 가을 Berriz Live", channel_id: OPERATOR_ID }), false);
});

test("ordinary videos and shorts are not touched", () => {
  for (const title of ["IVE 아이브 'ATTITUDE' MV", "가을 직캠 #Shorts", "241224 음악중심 무대", ""]) {
    assert.equal(isBerrizTitle(title), false, title);
  }
  for (const row of [
    { title: "IVE 아이브 'ATTITUDE' MV", channel: "starshipTV" },
    { title: "가을 직캠 #Shorts", channel: "MBCkpop" },
  ]) {
    assert.equal(isForeignBerrizRow(row), false, row.title);
  }
});

test("every Berriz LIVE row in the archive names the operator channel", () => {
  const videos = loadJson("videos.json");
  assert.ok(Array.isArray(videos) && videos.length > 0);
  for (const video of videos) {
    assert.ok(isOperatorChannel(video.channel_id, video.channel), `${video.video_id} ${video.channel}`);
  }
  const catalog = loadJson("catalog.json").filter(item => item.type === "berriz_live");
  assert.equal(catalog.length, videos.length, "the Berriz LIVE tab must keep every real episode");
});

test("no Berriz row from another channel survives in any table", () => {
  for (const file of ["contents.json", "videos.json", "youtube_lives.json", "catalog.json"]) {
    for (const row of loadJson(file)) {
      // The two confirmed legacy Bubble rows may remain until the next rebuild;
      // the web catalog and app snapshot must never publish them.
      if (isBlockedBubbleLiveRow(row)) assert.ok(BLOCKED_COMMUNITY_LIVE_IDS.has(row.video_id ?? row.id), row.title);
      else assert.equal(isBlockedBerrizRow(row), false,
        `${file}: ${row.video_id ?? row.id} ${row.channel} ${row.title}`);
    }
  }
});

test("the KiiiKiiiD subbed cuts are gone and their other uploads stay", () => {
  const removed = ["B0_sIno_Iig", "qLgNYJrqLzA", "j9eAF6hLxCs", "X3uLh-vsATg", "_eOH35riFJ4",
    "ZFoF079GEQ8", "SlMYMrk-S-A", "_jLxfPRXmeA", "IK92bvhvl8I", "o_EBGeh2KxI",
    "6bgBLvrVoGU", "kDNrH_xqweg"];
  for (const file of ["contents.json", "catalog.json"]) {
    const stored = new Set(loadJson(file).map(row => row.video_id ?? row.id));
    assert.deepEqual(removed.filter(id => stored.has(id)), [], file);
  }
  const kept = loadJson("contents.json").filter(row => row.channel === "KiiiKiiiD");
  assert.ok(kept.length > 0, "KiiiKiiiD's non-Berriz uploads are untouched");
  assert.ok(kept.some(row => !isBlockedBerrizRow(row)), "normal fan content must stay");
  for (const row of kept) if (!BLOCKED_COMMUNITY_LIVE_IDS.has(row.video_id)) assert.equal(isBlockedBerrizRow(row), false, row.title);
});

test("the site catalog drops an injected re-upload and keeps every real episode", async () => {
  const videos = loadJson("videos.json");
  const contents = loadJson("contents.json");
  const scratch = mkdtempSync(path.join(tmpdir(), "ikahive-berriz-"));
  for (const entry of readdirSync(root)) {
    // catalog.json is left out so loadCatalog builds from the archive files, which
    // is the path this test needs to exercise.
    if (["node_modules", ".next", ".git", "videos.json", "contents.json", "catalog.json", ".agent_tmp"].includes(entry)) continue;
    symlinkSync(path.join(root, entry), path.join(scratch, entry));
  }
  writeFileSync(path.join(scratch, "videos.json"), JSON.stringify([...videos, REUPLOAD]));
  writeFileSync(
    path.join(scratch, "contents.json"),
    JSON.stringify([
      ...contents,
      // same re-upload re-filed under the channel's own category
      { ...REUPLOAD, video_id: "yyyyyyyyyyy", group: "KiiiKiii", member: "가을",
        category: "KiiiKiiiD", published_at: "2026-12-24T20:00:00+09:00", duration: 3600 },
      // same re-upload re-filed as a short
      { ...REUPLOAD, video_id: "sssssssssss", group: "KiiiKiii", member: "가을",
        category: "KiiiKiiiD", published_at: "2026-12-24T20:00:00+09:00", duration: 60, shorts: true },
      // Berriz title with no channel at all
      { video_id: "uuuuuuuuuuu", title: "240101 무제 || 가을 Berriz Live", group: "IVE",
        member: "가을", category: "Variety", date: "2026-01-01",
        published_at: "2026-01-01T20:00:00+09:00", duration: 3600 },
      // an ordinary upload from the same channel must survive
      { video_id: "ccccccccccc", title: "KiiiKiii Behind", channel: "KiiiKiiiD", group: "KiiiKiii",
        member: "지유", category: "KiiiKiiiD", date: "2026-12-24",
        published_at: "2026-12-24T20:00:00+09:00", duration: 600 },
    ]),
  );

  const cwd = process.cwd();
  process.chdir(scratch);
  let catalog;
  try {
    const hooks = tsHooks();
    const { loadCatalog } = await import("../app/catalog.ts");
    hooks.deregister();
    catalog = loadCatalog();
    // Reproduce the actual production path: an already-generated catalog
    // contains stale community reuploads even though the runtime gate is updated.
    writeFileSync(path.join(scratch, "catalog.json"), JSON.stringify([
      ...catalog,
      { id: "oDgSSqnkiFY", type: "contents", title: "renamed", channel: "KiiiKiiiD", members: [] },
      { id: "newbubble01", type: "shorts", title: "키키 버블 LIVE", channel: "KiiiKiiiD", members: [] },
    ]));
    const published = loadCatalog();
    assert.ok(!published.some(item => ["oDgSSqnkiFY", "Y1Nbpj_eWV8", "newbubble01"].includes(item.id)));
    assert.ok(published.some(item => item.id === "ccccccccccc"), "ordinary video survives prebuilt catalog filtering");
  } finally {
    process.chdir(cwd);
  }

  assert.equal(
    catalog.filter(item => item.type === "berriz_live").length,
    videos.length,
    "the re-upload must not become an episode",
  );
  assert.ok(!catalog.some(item => item.id === REUPLOAD.video_id), "the re-upload must not appear at all");
  assert.ok(!catalog.some(item => item.id === "yyyyyyyyyyy"),
    "re-filing it as a contents row must not help either");
  assert.ok(!catalog.some(item => item.id === "uuuuuuuuuuu"), "an unattributed Berriz row stays out");
  assert.ok(catalog.some(item => item.id === "ccccccccccc"), "ordinary contents are untouched");
});

test("the render path and the RSS sync call the guard", () => {
  const catalog = read("app/catalog.ts");
  assert.match(catalog, /import \{ isBlockedBerrizRow \} from "\.\/berriz-source"/);
  assert.equal(catalog.match(/if \(isBlockedBerrizRow\(video\)\) continue;/g)?.length, 3,
    "contents, youtube_lives and videos.json all go through the guard");
  const sync = read("app/youtube-sync.ts");
  assert.match(sync, /stored\.filter\(video => !isBlockedBerrizRow\(video\)\)/);
  assert.match(sync, /if \(externalId && isOperatorChannel\(externalId\)\) return externalId;/);
  assert.match(sync, /if \(canonical && isOperatorChannel\(canonical\)\) return canonical;/);
  assert.match(sync, /if \(entryChannel && !isOperatorChannel\(entryChannel\)\) continue;/);
});

test("every collector applies the same channel rule", () => {
  const collector = read("fetch_videos.py");
  assert.match(collector, /if blocked_berriz_record\(record\):/);
  assert.match(collector, /"channel_id": info\.get\("channel_id"\)/);
  const watcher = read("watch_youtube.py");
  assert.match(watcher, /if owner_id and not is_operator_channel\(owner_id\):/);
  assert.match(watcher, /if blocked_berriz_record\(record\):/);
  // the radar and the Data API backfill feed contents.json, so they must refuse
  // a blocked Berriz row too instead of judging only the episode feed
  for (const file of ["collect_external.py", "api_records.py"]) {
    assert.match(read(file), /if blocked_wonyoung_record\(record\) or blocked_berriz_record\(record\):/, file);
  }
  const unified = read("unified.py");
  assert.equal(unified.match(/blocked_wonyoung_record\(record\) or blocked_berriz_record\(record\)/g)?.length, 3,
    "contents, youtube_lives and videos.json are filtered when the catalog is built");
  assert.match(unified, /kept, blocked = drop_blocked_berriz\(kept\)/);
});

test("the Python and TypeScript guards agree on the operator channel", () => {
  const python = read("berriz_source.py");
  const typescript = read("app/berriz-source.ts");
  assert.match(python, new RegExp(`OPERATOR_CHANNEL_ID = "${OPERATOR_ID}"`));
  assert.match(typescript, new RegExp(`OPERATOR_CHANNEL_ID = "${OPERATOR_ID}"`));
  for (const name of ["전지적시청자의시점", "omniscient viewpoint", "omniscient_viewpoint"]) {
    assert.ok(python.includes(`"${name}"`), `python guard misses ${name}`);
    assert.ok(typescript.includes(`"${name}"`), `typescript guard misses ${name}`);
  }
});

test("external Bubble LIVE cannot bypass the source gate as Variety", () => {
  for (const title of ["[SUB] 260724 KiiiKiii Bubble LIVE, HAUM", "[SUB] 260717 KiiiKiii Bubble LIVE, JIYU", "키키 버블 라이브", "Bubble-Live"]) {
    assert.equal(isBlockedBerrizRow({title, channel: "KiiiKiiiD", category:"Variety"}), true);
    assert.equal(isBlockedBerrizRow({title}), true);
  }
  assert.equal(isBlockedBerrizRow({title:"Bubble song dance challenge", channel:"KiiiKiiiD"}), false);
  assert.equal(isBlockedBerrizRow({title:"Bubble LIVE", channel_id:OPERATOR_ID}), false);
  for (const id of ["oDgSSqnkiFY", "Y1Nbpj_eWV8"]) {
    assert.ok(BLOCKED_COMMUNITY_LIVE_IDS.has(id));
    assert.equal(isBlockedBerrizRow({id, title:"renamed"}), true);
    assert.ok(read("berriz_source.py").includes(id));
  }
  assert.match(read("app/catalog.ts"), /parsed\.filter\(item => item\.type === "notice" \|\| !isBlockedBerrizRow\(item\)\)/);
});
