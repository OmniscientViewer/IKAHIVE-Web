import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const gallery = readFileSync(path.join(root, "app/gallery.tsx"), "utf8");
const mobile = readFileSync(path.join(root, "app/MobileView.tsx"), "utf8");
const player = readFileSync(path.join(root, "src/components/player/IkahiveUniversalPlayer.tsx"), "utf8");
const platform = readFileSync(path.join(root, "app/platform.ts"), "utf8");
const lock = readFileSync(path.join(root, "ARCHITECTURE_LOCK.md"), "utf8");

test("playback end handler stops in place and does not auto-advance", () => {
  const ended = gallery.match(/onEnded=\{\(\) => \{[\s\S]*?\n      \}\}/);
  assert.ok(ended, "onEnded handler missing");
  assert.equal(ended[0].includes("playAdjacent"), false);
  assert.equal(ended[0].includes("playVideo"), false);
  assert.match(ended[0], /setPlayerActive\(false\)/);
});

test("manual previous and next controls remain wired", () => {
  assert.match(gallery, /onPrevVideo=\{\(\) => playAdjacent\(-1\)\}/);
  assert.match(gallery, /onNextVideo=\{\(\) => playAdjacent\(1\)\}/);
  assert.match(mobile, /aria-label="이전 영상"/);
  assert.match(mobile, /aria-label="다음 영상"/);
});

test("embed URLs keep loop disabled", () => {
  assert.match(player, /loop:\s*"0"/);
  assert.equal(/loop:\s*"1"/.test(player), false);
  assert.match(lock, /재생 종료 이벤트에서 다음 영상으로 넘기는 동작은 두지 않는다/);
});

test("Android detection still keys off the frozen UA token", () => {
  assert.match(platform, /IKAHIVE-Android/);
  assert.match(gallery, /detectAndroidApp/);
});

test("mobile watch view never generates a continuous playlist", () => {
  assert.equal(mobile.includes("연속 재생"), false);
  assert.equal(mobile.includes("playlist.map"), false);
  assert.equal(gallery.includes("playlist={watchPlaylist}"), false);
  assert.equal(gallery.includes("buildPlaylist(playing"), false);
});

test("mobile regular comment area is independent of timed player chrome visibility", () => {
  assert.match(mobile, /<div className="opacity-100">\s*<RegularCommentSection/);
  assert.match(gallery, /active\.isContentEditable/);
});

test("mobile video titles wrap in full and group/member controls meet touch target size", () => {
  assert.match(mobile, /androidApp \? "line-clamp-2" : "whitespace-normal break-words \[overflow-wrap:anywhere\]"/);
  assert.match(mobile, /wrapLongTitles \? "whitespace-normal break-words \[overflow-wrap:anywhere\]" : "line-clamp-2"/);
  assert.match(mobile, /wrapLongTitles \? "break-words \[overflow-wrap:anywhere\]" : ""/);
  const styles = readFileSync(path.join(root, "app/globals.css"), "utf8");
  assert.match(styles, /\.mobile-shell:not\(\[data-android-app="1"\]\) \.mobile-group-panels \.group-tile,\s*\.mobile-shell:not\(\[data-android-app="1"\]\) \.mobile-group-panels \.member-pill \{\s*height: 2\.75rem;\s*min-height: 2\.75rem;/);
});

test("mobile web mini supports independent gestures, browsing and orientation without replacing the player", () => {
  const hook = readFileSync(path.join(root, "app/use-mobile-web-mini.ts"), "utf8");
  const styles = readFileSync(path.join(root, "app/globals.css"), "utf8");
  assert.match(mobile, /data-ikahive-mini=\{miniPlayer \? "" : undefined\}/);
  assert.match(mobile, /useBodyScrollLock\(Boolean\(\(stickyPlayer && !miniPlayer\)/);
  assert.match(mobile, /<div \{\.\.\.mini\.toolbar\}/);
  assert.match(hook, /setPointerCapture\(p\.id\)/);
  assert.match(hook, /pinchWebMini\(/);
  assert.match(hook, /requestAnimationFrame\(/);
  assert.match(hook, /window\.addEventListener\("orientationchange", fit\)/);
  assert.match(hook, /readStoredJson\("localStorage", STORAGE_KEY\)/);
  assert.match(hook, /writeStoredJson\("localStorage", STORAGE_KEY, prefs\(\)\)/);
  assert.match(hook, /\/api\/mobile-aspect\?v=/);
  assert.match(hook, /controller\.abort\(\)/);
  assert.match(mobile, /height: stickyPlayer && !miniPlayer \? 0 : headerHeight/);
  assert.match(mobile, /stickyPlayer && !miniPlayer \? "hidden" : "top-0"/);
  assert.match(gallery, /document\.querySelector\("\[data-ikahive-mini\]"\)/);
  assert.match(mobile, /useMobileWebMini\(!androidApp, playing\?\.video_id, shortsOpen\)/);
  assert.match(mobile, /onMinimize=\{!androidApp && mini\.canMinimize/);
  assert.match(mobile, /shortsOpen && !miniPlayer && shortsCommentsOpen/);
  assert.match(mobile, /miniPlayer && !androidApp \?/);
  assert.match(styles, /\.mobile-shell:not\(\[data-android-app="1"\]\) \.mobile-group-panels \.member-pill\[aria-pressed="true"\] \.member-dot::after/);
  assert.match(styles, /\.mobile-shell:not\(\[data-android-app="1"\]\) \.mobile-group-panels \.member-pill:not\(\[aria-pressed="true"\]\)/);
  assert.match(mobile, /!androidApp && \(members\.length > 0 \|\| group !== "all"\)/);
});
