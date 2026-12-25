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
const { isForeignBerrizRow, isOperatorChannel, isBerrizTitle } = await import("../app/berriz-source.ts");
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

test("the Contents archive keeps another channel's subbed cuts", () => {
  // contents.json archives what other channels publish about our groups, so a
  // [SUB] ... Berriz LIVE cut from KiiiKiiiD belongs there and is not an episode.
  const clips = loadJson("contents.json").filter(row => isForeignBerrizRow(row));
  assert.ok(clips.length > 0, "the archive holds KiiiKiiiD subbed cuts");
  const catalog = loadJson("catalog.json");
  for (const clip of clips) {
    assert.equal(clip.channel, "KiiiKiiiD");
    const item = catalog.find(entry => entry.id === clip.video_id);
    assert.ok(item, `${clip.video_id} must stay in the catalog`);
    assert.notEqual(item.type, "berriz_live");
  }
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
  // The same re-upload re-filed as a contents row is ordinary content, not an episode.
  writeFileSync(
    path.join(scratch, "contents.json"),
    JSON.stringify([...contents, {
      ...REUPLOAD,
      video_id: "yyyyyyyyyyy",
      group: "KiiiKiii",
      member: "가을",
      category: "KiiiKiiiD",
      published_at: "2026-12-24T20:00:00+09:00",
      duration: 3600,
    }]),
  );

  const cwd = process.cwd();
  process.chdir(scratch);
  let catalog;
  try {
    const hooks = tsHooks();
    const { loadCatalog } = await import("../app/catalog.ts");
    hooks.deregister();
    catalog = loadCatalog();
  } finally {
    process.chdir(cwd);
  }

  assert.equal(
    catalog.filter(item => item.type === "berriz_live").length,
    videos.length,
    "the re-upload must not become an episode",
  );
  assert.ok(!catalog.some(item => item.id === REUPLOAD.video_id), "the re-upload must not appear at all");
  const refiled = catalog.find(item => item.id === "yyyyyyyyyyy");
  assert.ok(refiled, "the contents row must still be archived");
  assert.equal(refiled.type, "contents", "it must not claim to be an episode");
  assert.ok(catalog.length > contents.length, "ordinary contents must still be in the catalog");
});

test("the render path and the RSS sync call the guard", () => {
  const catalog = read("app/catalog.ts");
  assert.match(catalog, /import \{ isForeignBerrizRow \} from "\.\/berriz-source"/);
  assert.equal(catalog.match(/if \(isForeignBerrizRow\(video\)\) continue;/g)?.length, 1,
    "only the episode table goes through the guard");
  const sync = read("app/youtube-sync.ts");
  assert.match(sync, /stored\.filter\(video => !isForeignBerrizRow\(video\)\)/);
  assert.match(sync, /if \(externalId && isOperatorChannel\(externalId\)\) return externalId;/);
  assert.match(sync, /if \(canonical && isOperatorChannel\(canonical\)\) return canonical;/);
  assert.match(sync, /if \(entryChannel && !isOperatorChannel\(entryChannel\)\) continue;/);
});

test("every collector applies the same channel rule", () => {
  const collector = read("fetch_videos.py");
  assert.match(collector, /if foreign_berriz_record\(record\):/);
  assert.match(collector, /"channel_id": info\.get\("channel_id"\)/);
  const watcher = read("watch_youtube.py");
  assert.match(watcher, /if owner_id and not is_operator_channel\(owner_id\):/);
  assert.match(watcher, /if destination == "videos" and foreign_berriz_record\(record\):/);
  // contents.json archives other channels' clips, so neither the radar nor the
  // Data API backfill may drop a row for the channel it came from.
  for (const file of ["collect_external.py", "api_records.py"]) {
    assert.ok(!read(file).includes("foreign_berriz_record"), `${file} must not judge the channel`);
  }
  const unified = read("unified.py");
  assert.equal(unified.match(/blocked_wonyoung_record\(record\) or foreign_berriz_record\(record\)/g)?.length, 1,
    "only the episode table is filtered when the catalog is built");
  assert.match(unified, /kept, foreign = drop_foreign_berriz\(kept\)/);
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
