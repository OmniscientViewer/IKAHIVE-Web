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

test("shorts controls toggle defaults to shown and is web-only", () => {
  assert.match(gallery, /\[shortsControlsHidden, setShortsControlsHidden\] = useState\(false\)/);
  assert.match(gallery, /const canToggleShortsControls = !isAndroidApp && Boolean\(playing && isShortsPlayback\(playing\)\)/);
  assert.match(gallery, /if \(!canToggleShortsControls\) setShortsControlsHidden\(false\)/);
  assert.match(gallery, /aria-pressed=\{shortsControlsHidden\}/);
  assert.match(gallery, /onClick=\{\(\) => setShortsControlsHidden\(hidden => !hidden\)\}/);
  assert.match(gallery, /shortsControlsHidden=\{canToggleShortsControls && shortsControlsHidden\}/);
});

test("shared icon is available in PC and mobile shorts layouts only", () => {
  assert.match(gallery, /shorts-action-rail[^"]*"[^>]*>\s*\{shortsControlsToggle\}/);
  assert.match(gallery, /shortsControlsToggle=\{shortsControlsToggle\}/);
  assert.match(mobile, /shorts-action-rail[^"]*"[^>]*>\s*\{shortsControlsToggle\}/);
  assert.match(gallery, /usesShortsWatchLayout\(section, playing\) \? \(\s*<div className="shorts-portrait-modal/);
});

test("hide does not change YouTube source, reload key, playback effect or error UI", () => {
  assert.match(player, /shortsControlsHidden = false/);
  assert.match(player, /shorts && !shortsControlsHidden \? \(\s*<div\s*className=\{\`shorts-status-overlay/);
  assert.match(player, /\[videoId, src\]\)/);
  assert.match(player, /controls: "0"/);
  assert.doesNotMatch(player.match(/const params = new URLSearchParams\([\s\S]*?const src = [^\n]+/)[0], /shortsControlsHidden/);
  assert.doesNotMatch(player.match(/<iframe[\s\S]*?\/>/)[0], /shortsControlsHidden/);
  assert.match(player, /allowFullScreen/);
  assert.match(player, /playbackError !== null \?/);
});

test("shorts always use the portrait layout regardless of title or saved PC wide preference", () => {
  assert.match(gallery, /function usesShortsWatchLayout\(section: SectionTab, video: Video\): boolean \{\s*return section === "shorts" \|\| isShortsPlayback\(video\);/);
  assert.match(gallery, /usesShortsWatchLayout\(section, playing\) \? \(\s*<div className="shorts-portrait-modal/);
  assert.doesNotMatch(gallery, /shortsWidePlayer|detectShortsLandscape|shortsLandscapeCache|playerFrameKey/);
  assert.match(gallery, /pcPremium && pcWide \? "pc-premium-wide"/);
  assert.match(mobile, /const cinema = Boolean\(stickyPlayer && !shortsOpen && \(cinemaMode \|\| landscape\)\)/);
});
