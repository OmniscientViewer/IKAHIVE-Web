import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const gallery = readFileSync(path.join(root, "app/gallery.tsx"), "utf8");
const mobile = readFileSync(path.join(root, "app/MobileView.tsx"), "utf8");
const css = readFileSync(path.join(root, "app/globals.css"), "utf8");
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


test("mobile watch view has no mini or native popup playback mode", () => {
  assert.doesNotMatch(mobile, /작게 보기|위치 이동|data-ikahive-mini|setMiniId|setCorner/);
  assert.doesNotMatch(gallery, /data-ikahive-mini/);
  assert.match(mobile, /const stickyPlayer = Boolean\(playing\);/);
  assert.match(gallery, /nativePipAllowed=\{!isMobileViewport\}/);
  assert.match(player, /picture-in-picture 'none'/);
  assert.match(player, /allowFullScreen/);
  assert.match(mobile, /onClose=\{onClosePlayer\}/);
});


test("regular mobile player gets a dedicated screen and non-overlay action row", () => {
  assert.match(mobile, /mobile-watch-screen fixed inset-0/);
  assert.match(mobile, /mobile-watch-content mx-auto flex w-full/);
  assert.match(mobile, /mobile-watch-controls/);
  assert.match(mobile, /mobile-watch-primary-actions/);
  assert.doesNotMatch(mobile, /watchActionsOpen|mobile-watch-secondary-actions|mobile-watch-fullscreen/);
  assert.match(mobile, /cinema \|\| \(stickyPlayer && !shortsOpen\) \? "hidden" : ""[\s\S]{0,100}aria-label="모바일 하단 메뉴"/);
  assert.match(mobile, /mobile-watch-info-card/);
  assert.match(mobile, /shorts-action-rail/);
});


test("regular mobile video pins its media and iframe to the 16:9 frame", () => {
  assert.match(mobile, /mobile-watch-frame mobile-watch-video relative aspect-video/);
  assert.match(mobile, /: "mobile-watch-media"/);
  assert.match(mobile, /: "mobile-watch-player-host"/);
  assert.match(css, /\.mobile-watch-screen \.mobile-watch-video \{[\s\S]*?aspect-ratio: 16 \/ 9;/);
  assert.match(css, /\.mobile-watch-screen \.mobile-watch-player-host \.ikahive-universal-player:not\(\.is-shorts\) iframe \{\s*position: absolute;\s*inset: 0;\s*display: block;\s*width: 100%;\s*height: 100%;/);
});


test("regular mobile iframe waits for measured dimensions without changing the iframe key on resize", () => {
  assert.match(gallery, /mobileMeasuredFrame=\{isMobileViewport && !isShortsPlayback\(playing\)\}/);
  assert.match(player, /const width = canvas.clientWidth;/);
  assert.match(player, /const height = canvas.clientHeight;/);
  assert.match(player, /\{frameReady \? <iframe/);
  assert.match(player, /width=\{measuredSize\?\.width\}/);
  assert.match(player, /height=\{measuredSize\?\.height\}/);
  assert.match(player, /key=\{\x60\$\{videoId\}-\$\{activeJump\?\.nonce \?\? 0\}\x60\}/);
  assert.doesNotMatch(mobile, /watchActionsOpen/);
  assert.match(mobile, /onClick=\{onPrevVideo\}/);
  assert.match(mobile, /onClick=\{onNextVideo\}/);
});


test("compact watch icons preserve the 44px touch target", () => {
  assert.match(css, /\.mobile-watch-screen \.mobile-watch-primary-actions \.player-fav-btn \{\s*width: 2\.75rem;\s*height: 2\.75rem;/);
  assert.match(css, /\.mobile-watch-screen \.mobile-watch-primary-actions \.player-fav-btn::before \{[\s\S]*?inset: 5px;/);
  assert.match(css, /\.mobile-watch-screen \.mobile-watch-primary-actions \.player-fav-btn > svg \{[\s\S]*?width: 1rem;\s*height: 1rem;/);
});


test("regular mobile watch view keeps only like and returns through browser history", () => {
  const actions = mobile.match(/<div className="mobile-watch-controls"[\s\S]*?\n          \) : null\}/)?.[0];
  assert.ok(actions);
  assert.equal((actions.match(/<button\b/g) ?? []).length, 1);
  assert.match(actions, /aria-label="좋아요"/);
  assert.doesNotMatch(actions, /더보기|전체화면|이전 영상|다음 영상/);
  assert.match(mobile, /showClose=\{shortsOpen\}/);
  assert.match(mobile, /\{showClose \? \(/);
  assert.doesNotMatch(mobile, /aria-label="전체화면 종료"|setCinemaMode/);
  assert.match(gallery, /const regularMobileBack = isMobileViewport && currentVideo && !isShortsPlayback\(currentVideo\)/);
  assert.match(gallery, /if \(regularMobileBack\) closePlayer\("replace"\)/);
  assert.match(gallery, /pcPremium \|\| isMobileViewport \? \{listUrl:/);
  assert.match(gallery, /pushPlayerHistory\(video.video_id, snapshot\)/);
  assert.match(player, /allowFullScreen/);
});
