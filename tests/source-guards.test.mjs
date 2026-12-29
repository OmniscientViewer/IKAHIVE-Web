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
const css = readFileSync(path.join(root, "app/globals.css"), "utf8");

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
  assert.match(mobile, /aria-label=\{ui\("이전\ 영상"\)\}/);
  assert.match(mobile, /aria-label=\{ui\("다음\ 영상"\)\}/);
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

test("web shorts use one native playback UI and only Android retains the legacy overlay", () => {
  assert.doesNotMatch(gallery + mobile + player, /shortsControlsHidden|shortsControlsToggle|canToggleShortsControls/);
  assert.match(gallery, /legacyAndroidShortsControls=\{isAndroidApp\}/);
  assert.match(player, /const useLegacyShortsOverlay = shorts && legacyAndroidShortsControls/);
  assert.match(player, /const webShortsNativeControls = shorts && !legacyAndroidShortsControls/);
  assert.match(player, /controls: useLegacyShortsOverlay \? "0" : "1"/);
  assert.match(player, /className=\{useLegacyShortsOverlay \? "shorts-embed-frame" : "block h-full w-full"\}/);
  assert.match(player, /\{useLegacyShortsOverlay \? \(\s*<div\s*className=\{\`shorts-status-overlay/);
  assert.match(player, /const shortsOverlayVisible = shortsPaused/);
  assert.match(player, /if \(!webShortsNativeControls\) postYoutubeCommand\(frame, "playVideo"\)/);
  assert.match(player, /if \(mobileInlineSeek \|\| webShortsNativeControls\)/);
  assert.match(player, /key=\{frameKey\}/);
  assert.match(player, /\[videoId, src, frameKey, useLegacyShortsOverlay, webShortsNativeControls\]/);
  assert.match(player, /allowFullScreen/);
  assert.match(player, /playbackError !== null \?/);
});

test("playback recovery retries everywhere and leaves for YouTube only when the video still exists", () => {
  assert.match(player, /const RECOVERABLE_PLAYBACK_ERRORS = new Set\(\[2, 5, 101, 150\]\)/);
  const start = player.indexOf("{playbackError !== null ?");
  const overlay = player.slice(start, player.indexOf("{useLegacyShortsOverlay ? (", start));
  assert.match(overlay, /다시 시도/, "retry is always offered after a failure");
  assert.match(overlay, /\{RECOVERABLE_PLAYBACK_ERRORS\.has\(playbackError\) \? \(\s*<a[\s\S]*?YouTube에서 보기/, "the original link is gated by the error code");
  assert.match(overlay, /playbackError === 100 \? "영상을 찾을 수 없습니다\."/, "a removed video is reported as missing");
  assert.match(player, /if \(state === 1\) \{\s*setPlaybackError\(null\)/, "normal playback clears the overlay");
});

test("the mobile shell drives the same player component as the PC console", () => {
  assert.match(gallery, /const modalPlayer = playing \? \(\s*<IkahiveUniversalPlayer/);
  assert.match(gallery, /modalPlayer=\{modalPlayer\}/, "the mobile shell receives that player");
  assert.match(mobile, /modalPlayer: ReactNode;/);
});

test("shorts original YouTube link sits with description keywords on PC and mobile web", () => {
  assert.match(gallery, /function ShortsYoutubeLink\(/);
  assert.match(gallery, /\{tagButtons\}\s*<ShortsYoutubeLink videoId=\{video.video_id\}/);
  assert.match(mobile, /showShortsYoutubeLink=\{!androidApp\}/);
  assert.match(mobile, /\{tagButtons\}\{playlistButtons\}\s*\{showShortsYoutubeLink \? <ShortsYoutubeLink videoId=\{video.video_id\}/);
  assert.match(gallery, /shorts-action-rail[^"]*"[^>]*>\s*<button\s+type="button"\s+aria-label=\{ui\("상세\ 설명"\)\}/);
  // No self-made YouTube view button anywhere: the rail starts with the detail toggle.
  assert.doesNotMatch(mobile, /youtube-logo-btn/);
  assert.match(mobile, /shorts-action-rail z-10 flex shrink-0 flex-col items-center gap-2\.5"[\s\S]{0,400}aria-label=\{ui\("상세\ 설명"\)\}/);
});

test("shorts always use the portrait layout regardless of title or saved PC wide preference", () => {
  assert.match(gallery, /function usesShortsWatchLayout\(section: SectionTab, video: Video\): boolean \{\s*return section === "shorts" \|\| isShortsPlayback\(video\);/);
  assert.match(gallery, /usesShortsWatchLayout\(section, playing\) \? \(\s*<div className="shorts-portrait-modal/);
  assert.doesNotMatch(gallery, /shortsWidePlayer|detectShortsLandscape|shortsLandscapeCache|playerFrameKey/);
  assert.match(gallery, /pcPremium && pcWide \? "pc-premium-wide"/);
  assert.match(mobile, /const cinema = Boolean\(stickyPlayer && !shortsOpen && \(cinemaMode \|\| landscape\)\)/);
});

test("mobile web keeps one fullscreen owner (YouTube) and one shorts control rail", () => {
  // The self-made fullscreen toggle is only kept for the Android WebView.
  assert.match(mobile, /\{!shortsOpen && androidApp \? \(\s*<button\s+type="button"\s+aria-label=\{ui\("전체화면"\)\}/);
  // Shorts lost the up/down video switches; the regular rail keeps its pair.
  const prevButtons = mobile.match(/aria-label=\{ui\("이전\ 영상"\)\}/g) ?? [];
  const nextButtons = mobile.match(/aria-label=\{ui\("다음\ 영상"\)\}/g) ?? [];
  assert.equal(prevButtons.length, 1);
  assert.equal(nextButtons.length, 1);
});

test("mobile ±10s seek is icon-only, 48px, and clamped to the video", () => {
  assert.match(mobile, /const seekBy = \(delta: number\) => \{/);
  assert.match(mobile, /player\.seek\(Math\.min\(upper, Math\.max\(0, current \+ delta\)\)\)/);
  assert.match(mobile, /aria-label=\{ui\("10초\ 뒤로"\)\}/);
  assert.match(mobile, /aria-label=\{ui\("10초\ 앞으로"\)\}/);
  assert.match(mobile, /!cinema && !shortsOpen && canSeek \?/);
  assert.match(css, /\.mobile-seek-btn \{[^}]*width: 48px;[^}]*height: 48px;[^}]*background: transparent;/);
});

test("shorts keep a 9:16 portrait frame, and only the Android side panel shrinks it", () => {
  assert.match(mobile, /aspect-\[9\/16\][^`]*\$\{androidApp && shortsDetailsOpen \? "w-\[min\(190px/);
  assert.match(mobile, /w-\[min\(265px,calc\(100vw-4rem\)\)\] md:w-\[315px\]/);
});

test("the WebSub callback verifies its signature before it dispatches anything", () => {
  const hub = readFileSync(path.join(root, "app/api/youtube-hub/route.ts"), "utf8");
  assert.match(hub, /timingSafeEqual/);
  assert.match(hub, /x-hub-signature-256/);
  assert.ok(hub.indexOf("signatureMatches(body, signature)") < hub.indexOf("/dispatches"),
    "the dispatch must happen only after the signature check");
  assert.match(hub, /hub\.challenge/);
});

test("the collector keeps the Data API first and the scraper as a fallback", () => {
  const watcher = readFileSync(path.join(root, "watch_youtube.py"), "utf8");
  const radar = watcher.match(/def latest_keyword_uploads[\s\S]*?\n\n\n/);
  assert.ok(radar, "latest_keyword_uploads missing");
  assert.ok(radar[0].indexOf("api_keyword_uploads") < radar[0].indexOf("youtube.com/results"),
    "the Data API path must run before the HTML scraper");
  const collector = readFileSync(path.join(root, "api_collect.py"), "utf8");
  assert.match(collector, /class Collector/);
  assert.match(collector, /def backfill/);
  assert.match(collector, /YOUTUBE_API_KEY is not set; API discovery skipped/);
});

test("self-made like, share and YouTube view entry points stay removed on web", () => {
  for (const source of [gallery, mobile]) {
    assert.doesNotMatch(source, /aria-label="좋아요"/);
    assert.doesNotMatch(source, /aria-label="링크 복사"/);
    assert.doesNotMatch(source, /archive-favorites/);
    assert.doesNotMatch(source, /toggleFavorite|favoriteSet|onFavorites/);
  }
  // Only the short-original bridge and notice source links may reach YouTube.
  assert.doesNotMatch(gallery, /youtube\.com\/watch\?v=\$\{playing\.video_id\}/);
  assert.match(gallery, /function ShortsYoutubeLink\(/);
});

test("desktop header wordmark is crisp without changing mobile or player branding", () => {
  assert.match(gallery, /const pcPremium = viewReady && !isMobileViewport && !isAndroidApp;/);
  const rule = css.match(/\.pc-premium \.site-logo-stage \.site-logo-wordmark,\s*\.pc-premium \.site-logo-stage:hover \.site-logo-wordmark \{([^}]+)\}/);
  assert.ok(rule, "desktop-only header wordmark rule missing");
  for (const declaration of ["background: none;", "background-clip: border-box;", "color: #ffffff;", "font-size: clamp(1.65rem, 4vw, 2.3rem);", "-webkit-text-stroke: 0.5px #d1d5db;", "filter: none;", "animation: none;"]) {
    assert.ok(rule[1].includes(declaration), declaration);
  }
  assert.match(css, /\.mobile-logo-wordmark \{[^}]*filter: drop-shadow/);
  assert.match(css, /\.mobile-logo-wordmark:hover \{[^}]*animation: logo-twilight-shimmer 500ms/);
  assert.match(css, /\.player-home-logo:focus-visible \.player-home-logo-word \{[^}]*animation: logo-twilight-shimmer 500ms/);
});

test("PC header keeps a compact logo composition and no backdrop blur", () => {
  const header = css.match(/\.pc-premium > header \{([^}]+)\}/);
  assert.ok(header, "PC-only header rule missing");
  assert.match(header[1], /background: linear-gradient\(180deg, #1e2432 0%, #11131f 100%\)/);
  assert.match(header[1], /backdrop-filter: none;/);
  assert.match(css, /\.pc-premium > header > div \{[^}]*padding-block: 0.75rem 0.85rem;/);
  assert.match(css, /\.pc-premium \.site-logo-stage \{[^}]*width: min\(100%, 26rem\);/);
  assert.match(css, /\.pc-premium \.site-logo-stage \.site-logo-starlight \{[^}]*height: 6.5rem;/);
});

test("PC inline header moves only the existing dock and preserves group panel and focus behavior", () => {
  assert.match(gallery, /\{pcPremium && !focusMode \? \(\s*<div id="archive-explorer" className="pc-header-nav flex justify-center">\s*<OneUiDock tab=\{dockTabFor\(section\)\} onTab=\{selectDockTab\}/);
  assert.match(gallery, /\{!pcPremium \? \(\s*<div id="archive-explorer" className="flex justify-center">\s*<OneUiDock/);
  assert.match(gallery, /grid-cols-1 gap-2 md:grid-cols-\[1fr_auto_1fr\]/);
  assert.match(gallery, /const topRow = names.slice\(0, 3\);\s*const bottomRow = names.slice\(3\);/);
  assert.match(css, /\.pc-premium > header > \.pc-header-inline \{\s*flex-wrap: wrap;/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\.pc-premium > header > \.pc-header-inline \{\s*flex-wrap: nowrap;/);
  assert.match(css, /\.pc-premium \.pc-header-nav \.oneui-dock \.oneui-tab \{[^}]*flex-direction: row;/);
  assert.match(css, /\.pc-premium \.pc-header-inline \.site-logo-stage:hover \.site-logo-wordmark \{[^}]*font-size: 1.7rem;/);
});

test("hover preview progress bar seeks by click and drag and never leaves the preview", () => {
  const at = gallery.indexOf('className="hover-preview-progress"');
  assert.ok(at > 0, "hover preview progress bar missing");
  const close = gallery.indexOf("</span>\n        </>", at);
  assert.ok(close > at, "hover preview progress bar markup missing");
  const markup = gallery.slice(at, close);
  assert.match(markup, /role="slider"/);
  assert.match(markup, /onPointerDown=\{\(event\) => \{[\s\S]*?setPointerCapture\(event\.pointerId\)[\s\S]*?seekFromPointer\(event\)/);
  assert.match(markup, /onPointerMove=\{\(event\) => \{[\s\S]*?hasPointerCapture\(event\.pointerId\)[\s\S]*?seekFromPointer\(event\)/);
  assert.match(markup, /onPointerUp=\{\(event\) => \{[\s\S]*?releasePointerCapture/);
  assert.match(markup, /onClick=\{\(event\) => \{[\s\S]*?seekFromPointer\(event\)/);
  assert.equal(
    (markup.match(/stopPreviewControlEvent\(event\)/g) || []).length >= 4,
    true,
    "every seek gesture must stop before the card click",
  );
  assert.match(gallery, /const seekFromPointer = useCallback\(/);
  assert.match(
    gallery,
    /const ratio = rect\.width > 0 \? Math\.min\(1, Math\.max\(0, \(event\.clientX - rect\.left\) \/ rect\.width\)\) : 0;/,
  );
  assert.match(gallery, /aria-label=\{muted \? ui\("미리보기 소리 켜기"\)/);
  assert.match(gallery, /applyCaptions\(!captionsRef\.current\)/);
  assert.match(css, /\.hover-preview-progress \{[^}]*bottom: 0;[^}]*touch-action: none;/);
});
