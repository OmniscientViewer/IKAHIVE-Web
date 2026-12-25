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

test("no other table smuggles an operator title shape from another channel", () => {
  for (const file of ["contents.json", "youtube_lives.json"]) {
    for (const row of loadJson(file)) {
      assert.ok(!isBerrizTitle(row.title), `${file}: ${row.video_id} ${row.title}`);
    }
  }
});

test("the site catalog drops an injected re-upload and keeps every real episode", async () => {
  const videos = loadJson("videos.json");
  const contents = loadJson("contents.json");
  const scratch = mkdtempSync(path.join(tmpdir(), "ikahive-berriz-"));
  for (const entry of readdirSync(root)) {
    if (["node_modules", ".next", ".git", "videos.json", "contents.json", ".agent_tmp"].includes(entry)) continue;
    symlinkSync(path.join(root, entry), path.join(scratch, entry));
  }
  writeFileSync(path.join(scratch, "videos.json"), JSON.stringify([...videos, REUPLOAD]));
  // The same re-upload re-filed as a Variety contents row is the bypass case.
  writeFileSync(
    path.join(scratch, "contents.json"),
    JSON.stringify([...contents, { ...REUPLOAD, video_id: "yyyyyyyyyyy" }]),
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
  assert.ok(!catalog.some(item => item.id === "yyyyyyyyyyy"), "the Variety re-filing must not appear either");
  assert.ok(catalog.length > contents.length, "ordinary contents must still be in the catalog");
});

test("the render path and the RSS sync call the guard", () => {
  const catalog = read("app/catalog.ts");
  assert.match(catalog, /import \{ isForeignBerrizRow \} from "\.\/berriz-source"/);
  assert.equal(catalog.match(/if \(isForeignBerrizRow\(video\)\) continue;/g)?.length, 3,
    "contents, youtube_lives and videos.json all go through the guard");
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
  assert.match(watcher, /if foreign_berriz_record\(record\):/);
  const radar = read("collect_external.py");
  assert.match(radar, /if foreign_berriz_record\(record\):/);
  const api = read("api_records.py");
  assert.match(api, /if foreign_berriz_record\(record\):/);
  const unified = read("unified.py");
  assert.equal(unified.match(/blocked_wonyoung_record\(record\) or foreign_berriz_record\(record\)/g)?.length, 3,
    "contents, youtube_lives and videos.json are filtered when the catalog is built");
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
