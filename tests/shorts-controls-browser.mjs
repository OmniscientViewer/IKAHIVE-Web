import assert from "node:assert/strict";
import { emulate, launchBrowser, UA } from "./chrome-cdp.mjs";

const host = ".ikahive-universal-player.is-shorts";
const iframe = host + " iframe";
const settle = "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))";

async function inspect(page, profile, stage) {
  const state = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(host)});
    const frame = root?.querySelector("iframe");
    if (!frame) return null;
    const f = frame.getBoundingClientRect(), p = frame.parentElement.getBoundingClientRect();
    return {
      frames: document.querySelectorAll(".ikahive-universal-player iframe").length,
      overlays: root.querySelectorAll(".shorts-status-overlay").length,
      controls: new URL(frame.src).searchParams.get("controls"),
      cropped: Math.abs(f.y - p.y) > 1 || Math.abs(f.height - p.height) > 1,
      path: new URL(frame.src).pathname,
      sameFrame: window.__ikahiveTestFrame === frame,
    };
  })()`);
  assert.ok(state, profile + " " + stage + ": Shorts player missing");
  assert.equal(state.frames, 1, profile + " " + stage + ": duplicate iframe");
  const legacy = profile === "androidUA";
  assert.equal(state.controls, legacy ? "0" : "1", profile + " " + stage + ": incorrect control owner");
  assert.equal(state.overlays, legacy ? 1 : 0, profile + " " + stage + ": duplicate playback UI");
  if (!legacy) assert.equal(state.cropped, false, profile + " " + stage + ": cropped iframe");
  return state;
}

// Exercise the built application without making network playback a test dependency.
// The synthetic iframe messages below exercise IKAHIVE's actual event handlers;
// they are not a test of YouTube's own playback engine or a physical Android phone.
async function sendState(page, payload) {
  await page.evaluate(`(() => {
    const frame = document.querySelector(${JSON.stringify(iframe)});
    window.dispatchEvent(new MessageEvent("message", {
      source: frame.contentWindow,
      origin: "https://www.youtube-nocookie.com",
      data: JSON.stringify(${JSON.stringify(payload)})
    }));
  })()`);
  await page.evaluate(settle);
}

export async function verifyShortsControls(base) {
  const results = [];
  for (const [profile, userAgent] of Object.entries({pc: UA.pc, mobile: UA.mobile, androidUA: UA.androidApp})) {
    const browser = await launchBrowser();
    try {
      const { page } = browser;
      const mobile = profile !== "pc";
      await emulate(page, {width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile, userAgent});
      await page.send("Network.setBlockedURLs", {urls: ["*://www.youtube-nocookie.com/*", "*://www.youtube.com/*"]});
      await page.goto(base + "/?tab=shorts");
      // The Shorts controls are driven by the Korean labels this suite asserts;
      // the browser locale is otherwise free to choose English or Japanese.
      await page.evaluate(`localStorage.setItem('ikahive.ui.language.v1','ko'); location.reload()`);
      await page.waitFor("Boolean(document.querySelector('[role=tab][data-tab=shorts][aria-selected=true]'))");
      await page.waitFor("Boolean(document.querySelector('.video-card button, .archive-list-card button'))");
      await page.evaluate("document.querySelector('.video-card button, .archive-list-card button').click()");
      await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(iframe)}))`);
      await page.evaluate(settle);
      await page.evaluate(`window.__ikahiveTestFrame = document.querySelector(${JSON.stringify(iframe)}); true`);
      const initial = await inspect(page, profile, "initial");
      if (profile === "mobile" || profile === "androidUA") {
        await page.evaluate(`document.querySelector('button[aria-label="상세 설명"]').click()`);
        const selector = profile === "mobile" ? ".shorts-below-details" : ".shorts-side-details";
        await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
        await page.evaluate(settle);
        const layout = await page.evaluate(`(() => {
          const frame = document.querySelector(${JSON.stringify(iframe)});
          const details = document.querySelector(${JSON.stringify(selector)});
          return { below: details.getBoundingClientRect().top >= frame.getBoundingClientRect().bottom - 1,
            sameFrame: frame === window.__ikahiveTestFrame,
            wrongPanel: Boolean(document.querySelector(${JSON.stringify(profile === "mobile" ? ".shorts-side-details" : ".shorts-below-details")})) };
        })()`);
        assert.equal(layout.sameFrame, true);
        assert.equal(layout.wrongPanel, false);
        if (profile === "mobile") assert.equal(layout.below, true, "Mobile web description must sit below Shorts");
        await page.evaluate(`document.querySelector('button[aria-label="상세 설명"]').click()`);
        await page.waitFor(`!document.querySelector(${JSON.stringify(selector)})`);
      }
      if (profile !== "androidUA") {
        for (const state of [-1, 1, 3, 2, 1, 0]) {
          await sendState(page, {event: "onStateChange", info: state});
          assert.equal((await inspect(page, profile, "state " + state)).sameFrame, true, profile + ": unexpected iframe recreation");
        }
        // Simulate an embed error then retry at the same URL; the new iframe
        // must be the sole player and its error listener must be reattached.
        await sendState(page, {event: "onError", info: 150});
        await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(host + " [role=alert]")}))`);
        await page.evaluate(`document.querySelector(${JSON.stringify(host + " [role=alert] button")}).click()`);
        await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(iframe)}) && document.querySelector(${JSON.stringify(iframe)}) !== window.__ikahiveTestFrame)`);
        await page.evaluate(settle);
        await inspect(page, profile, "retry");
        await sendState(page, {event: "onError", info: 150});
        await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(host + " [role=alert]")}))`);
        await page.evaluate(`document.querySelector(${JSON.stringify(host + " [role=alert] button")}).click()`);
        await page.evaluate(settle);
        if (mobile) {
          // Mobile web and Android shorts carry no up/down switches; the list is
          // the only place to change videos, so the player must not gain one.
          assert.equal(
            await page.evaluate(`Boolean(document.querySelector('button[aria-label="다음 영상"], button[aria-label="이전 영상"]'))`),
            false,
            profile + ": shorts still expose up/down video switches",
          );
          await inspect(page, profile, "no-nav");
        } else {
          await page.evaluate(`document.querySelector('button[aria-label="다음 영상"]:not(:disabled)').click()`);
          await page.waitFor(`(() => { const f = document.querySelector(${JSON.stringify(iframe)}); return f && new URL(f.src).pathname !== ${JSON.stringify(initial.path)}; })()`);
          await page.evaluate(settle);
          await inspect(page, profile, "next");
        }
      }
      results.push({profile, controls: initial.controls, overlays: initial.overlays, frames: initial.frames, states: profile === "pc" ? "startup / playing / buffering / paused / ended / retry / next" : profile === "mobile" ? "startup / playing / buffering / paused / ended / retry / no-nav" : "legacy initial state"});
    } finally {
      await browser.close();
    }
  }
  return results;
}
