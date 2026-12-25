import assert from "node:assert/strict";
import { emulate, launchBrowser, UA } from "./chrome-cdp.mjs";

const BASE = process.env.IKAHIVE_BASE_URL || "http://localhost:3100";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PROFILES = {
  pc: { width: 1440, height: 900, mobile: false, userAgent: UA.pc },
  mobile: { width: 390, height: 844, mobile: true, userAgent: UA.mobile },
  android: { width: 390, height: 844, mobile: true, userAgent: UA.androidApp },
};
const BUCKETS = ["All", "Stage", "Original Contents", "Variety", "MV", "Cover"];

async function boot(profile) {
  const browser = await launchBrowser();
  const page = browser.page;
  await emulate(page, PROFILES[profile]);
  await page.goto(BASE);
  await page.waitFor("Boolean(document.querySelector('[role=tab][data-tab=contents]'))", 40000);
  await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0", 40000);
  await page.evaluate("window.__ikhMark = 'alive'");
  return { browser, page };
}

const cards = (page) =>
  page.evaluate("document.querySelectorAll('.video-card, .archive-list-card').length");
const players = (page) => page.evaluate("document.querySelectorAll('iframe[src*=youtube]').length");
const frameSrc = (page) =>
  page.evaluate("document.querySelector('iframe[src*=youtube]')?.getAttribute('src') || ''");

async function clickTab(page, id) {
  await page.evaluate(`document.querySelector('[role=tab][data-tab="${id}"]')?.click()`);
  await page.waitFor(
    `document.querySelector('[role=tab][data-tab="${id}"]')?.getAttribute('aria-selected') === 'true'`,
  );
}

async function clickByText(page, selector, text) {
  const hit = await page.evaluate(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((node) => (node.textContent || '').replace(/\\s+/g, ' ').trim() === ${JSON.stringify(text)});
    if (!el) return false;
    el.click();
    return true;
  })()`);
  return hit;
}

async function clickLabel(page, label) {
  const hit = await page.evaluate(`(() => {
    const el = document.querySelector('[aria-label=${JSON.stringify(label)}]');
    if (!el) return false;
    el.click();
    return true;
  })()`);
  return hit;
}

async function runProfile(profile) {
  const { browser, page } = await boot(profile);
  const steps = [];
  const mobileShell = profile !== "pc";
  try {
    // 1. Unified six-bucket filter, no Review/Official/Music shown to users.
    const labels = await page.evaluate(
      "[...document.querySelectorAll('.content-bucket-pill')].map((el) => el.textContent.trim())",
    );
    assert.deepEqual(labels, BUCKETS, `${profile}: contents filters are not the six unified buckets`);
    const banned = await page.evaluate(
      "[...document.querySelectorAll('.content-bucket-pill, [role=tab]')].map((el) => el.textContent.trim()).filter((t) => /Review|Official|Music Show/i.test(t))",
    );
    assert.deepEqual(banned, [], `${profile}: internal bucket leaked into a user filter`);

    await clickByText(page, ".content-bucket-pill", "Stage");
    await page.waitFor("Boolean(document.querySelector('.content-bucket-pill[aria-pressed=true]'))");
    const stageCards = await cards(page);
    assert.ok(stageCards > 0, `${profile}: Stage bucket rendered no cards`);
    await clickByText(page, ".content-bucket-pill", "Cover");
    await sleep(300);
    const coverCards = await cards(page);
    assert.ok(coverCards > 0, `${profile}: Cover bucket rendered no cards`);
    await clickByText(page, ".content-bucket-pill", "All");
    await sleep(300);
    steps.push({ step: "buckets", stage: stageCards, cover: coverCards, all: await cards(page) });

    // 2. Member tag: instant select, visible highlight, removable.
    const member = await page.evaluate(`(() => {
      const pill = document.querySelector('.member-pill');
      if (!pill) return null;
      pill.click();
      return { name: pill.textContent.trim(), lit: pill.getAttribute('data-lit') };
    })()`);
    assert.ok(member, `${profile}: no member pill rendered`);
    await sleep(400);
    const pressed = await page.evaluate(
      "[...document.querySelectorAll('.member-pill[aria-pressed=true]')].map((el) => el.textContent.trim())",
    );
    assert.deepEqual(pressed, [member.name], `${profile}: member selection did not stick`);
    const filtered = await cards(page);
    assert.ok(filtered > 0, `${profile}: member filter emptied the list`);
    await page.evaluate(`[...document.querySelectorAll('.member-pill')].find((el) => el.getAttribute('aria-pressed') === 'true')?.click()`);
    await sleep(300);
    steps.push({ step: "member", name: member.name, cards: filtered });

    // 3. Like, share and plain YouTube entry points must be gone.
    const leftovers = await page.evaluate(`(() => {
      const text = (el) => (el.textContent || '').trim();
      const buttons = [...document.querySelectorAll('button, a, [role=button]')];
      return {
        like: buttons.filter((el) => /^(좋아요|좋아요 취소)$/.test(text(el)) || /좋아요/.test(el.getAttribute('aria-label') || '')).length,
        share: buttons.filter((el) => /^공유$/.test(text(el)) || /공유|링크 복사/.test(el.getAttribute('aria-label') || '')).length,
        youtube: buttons.filter((el) => /YouTube에서 보기|유튜브에서 보기/.test(text(el))).length,
        heart: document.querySelectorAll('[class*=heart], [data-heart], [data-like]').length,
      };
    })()`);
    assert.deepEqual(leftovers, { like: 0, share: 0, youtube: 0, heart: 0 }, `${profile}: removed control came back`);

    // 4. Tab switching in the list view keeps one shell and never reloads.
    await clickTab(page, "shorts");
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0");
    await clickTab(page, "contents");
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0");
    assert.equal(await players(page), 0, `${profile}: list view already holds a player`);

    // 5. Shorts player: seek, fullscreen, detail panel, original link.
    await clickTab(page, "shorts");
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0");
    await page.evaluate("document.querySelector('.video-card button, .archive-list-card button')?.click()");
    await page.waitFor("document.querySelectorAll('iframe[src*=youtube]').length === 1", 20000);
    assert.ok(
      await page.evaluate(`Boolean(document.querySelector('[aria-label="상세 설명"]'))`),
      `${profile}: shorts detail control missing`,
    );
    await clickLabel(page, "상세 설명");
    await sleep(500);
    const original = await page.evaluate(`(() => {
      const link = document.querySelector('[data-shorts-original-link], [data-shorts-full-link]');
      return link ? (link.getAttribute('href') || '') : '';
    })()`);
    if (profile === "android") {
      assert.equal(original, "", "android: shorts original link must stay inside the app");
    } else {
      assert.match(original, /(youtube\.com\/(watch\?v=|shorts\/)|\/\?v=)/, `${profile}: shorts original link missing`);
    }
    assert.ok(
      await page.evaluate("Boolean(document.querySelector('.shorts-side-details, .shorts-below-details'))"),
      `${profile}: shorts detail panel did not open`,
    );
    await clickLabel(page, "상세 설명");
    assert.equal(await players(page), 1, `${profile}: shorts player duplicated`);
    await page.evaluate(`(() => {
      const close = [...document.querySelectorAll('button')].find((el) => /닫기/.test(el.getAttribute('aria-label') || ''));
      close?.click();
    })()`);
    await sleep(400);

    // 6. Watch player: single instance, autoplay, details, hashtags, watch later.
    await clickTab(page, "contents");
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0");
    await page.evaluate("document.querySelector('.video-card button, .archive-list-card button')?.click()");
    await page.waitFor("document.querySelectorAll('iframe[src*=youtube]').length >= 1", 20000);
    const src = await frameSrc(page);
    assert.match(src, /autoplay=1/, `${profile}: player did not autoplay`);
    assert.equal(await players(page), 1, `${profile}: more than one player instance`);

    let details = null;
    if (await page.evaluate("Boolean(document.querySelector('[data-player-details-toggle]'))")) {
      const before = await page.evaluate(
        "document.querySelector('[data-description-body]')?.getBoundingClientRect().height || 0",
      );
      await page.evaluate("document.querySelector('[data-player-details-toggle]')?.click()");
      await sleep(350);
      const expanded = await page.evaluate(
        "document.querySelector('[data-description-body]')?.getBoundingClientRect().height || 0",
      );
      await page.evaluate("document.querySelector('[data-player-details-toggle]')?.click()");
      await sleep(300);
      const collapsed = await page.evaluate(
        "document.querySelector('[data-description-body]')?.getBoundingClientRect().height || 0",
      );
      assert.ok(expanded > 0, `${profile}: description body stayed hidden after expanding`);
      details = { before: Math.round(before), expanded: Math.round(expanded), collapsed: Math.round(collapsed) };
    }
    const hashtags = await page.evaluate(
      "document.querySelectorAll('[data-description-hashtags] button, [data-description-hashtags] a').length",
    );
    assert.ok(hashtags <= 4, `${profile}: hashtags exceeded the four-tag contract (${hashtags})`);

    if (mobileShell) {
      const watchControls = await page.evaluate(`(() => ({
        seekBack: Boolean(document.querySelector('[aria-label="10초 뒤로"]')),
        seekForward: Boolean(document.querySelector('[aria-label="10초 앞으로"]')),
        fullscreen: Boolean(document.querySelector('[aria-label="전체화면"]')),
        watchLater: Boolean(document.querySelector('[aria-label="나중에 볼 동영상"]')),
      }))()`);
      assert.deepEqual(
        watchControls,
        { seekBack: true, seekForward: true, fullscreen: profile === "android", watchLater: true },
        `${profile}: watch player controls missing`,
      );
      await clickLabel(page, "10초 앞으로");
      await clickLabel(page, "10초 뒤로");
      assert.equal(await players(page), 1, `${profile}: seeking spawned a second player`);

      // Watch later and history are local stores: add one row, read both back.
      const added = await page.evaluate(`(() => {
        const target = document.querySelector('.player-fav-btn')
          || document.querySelector('article button[aria-label="나중에 볼 동영상"]');
        if (!target) return false;
        target.click();
        return true;
      })()`);
      assert.ok(added, `${profile}: no watch-later control rendered`);
      await sleep(400);
      const saved = await page.evaluate(`(() => ({
        later: JSON.parse(window.localStorage.getItem('archive-watch-later') || '[]'),
        recent: JSON.parse(window.localStorage.getItem('archive-recent') || '[]'),
      }))()`);
      assert.ok(saved.later.length > 0, `${profile}: watch later did not persist`);
      assert.ok(saved.recent.length > 0, `${profile}: watch history did not persist`);

      await clickLabel(page, "플레이어 닫기");
      await sleep(300);
      await clickLabel(page, "나중에 볼 동영상");
      await sleep(500);
      const laterCards = await cards(page);
      assert.ok(laterCards > 0, `${profile}: watch later list is empty`);
      await clickLabel(page, "최근 시청 기록");
      await sleep(500);
      assert.ok((await cards(page)) > 0, `${profile}: history list is empty`);
      await clickLabel(page, "나중에 볼 동영상");
      await sleep(300);
      steps.push({ step: "stores", later: saved.later.length, recent: saved.recent.length, laterCards });
    }

    // 8. Release notes: platform-scoped, never the internal auto-collect log.
    await clickLabel(page, "업데이트 내역");
    await sleep(600);
    const notes = await page.evaluate(`(() => {
      const panel = document.querySelector('[aria-labelledby=release-notes-title]') || document.body;
      const text = panel.innerText || '';
      return {
        visible: text.length > 0,
        autoLog: /자동 수집 업데이트 \d{4}\.\d{2}\.\d{2}/.test(text),
        entries: [...panel.querySelectorAll('article, li')].length,
      };
    })()`);
    assert.equal(notes.autoLog, false, `${profile}: internal auto-collect log reached the notes panel`);
    await clickLabel(page, "업데이트 내역 닫기");

    // 9. Scroll and marker: nothing remounted the document.
    await page.evaluate("window.scrollTo(0, 600)");
    await sleep(300);
    const state = await page.evaluate(`(() => ({
      mark: window.__ikhMark,
      nav: performance.getEntriesByType('navigation').length,
      scrolled: window.scrollY,
      players: document.querySelectorAll('iframe[src*=youtube]').length,
    }))()`);
    assert.equal(state.mark, "alive", `${profile}: document reloaded during interaction`);
    assert.equal(state.nav, 1, `${profile}: navigation count ${state.nav}`);
    steps.push({ step: "player", details, hashtags, original: original.slice(0, 60), scrolled: state.scrolled });

    // 10. Viewport sweep: 320~600dp, then landscape, without rebuilding the player.
    if (mobileShell) {
      await clickTab(page, "contents");
      await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0");
      await page.evaluate("document.querySelector('.video-card button, .archive-list-card button')?.click()");
      await page.waitFor("document.querySelectorAll('iframe[src*=youtube]').length === 1", 20000);
      await sleep(600);
      const before = await frameSrc(page);
      const sweep = [];
      for (const width of [320, 360, 600]) {
        await emulate(page, { ...PROFILES[profile], width, height: 780 });
        await sleep(400);
        const overflow = await page.evaluate(
          "document.documentElement.scrollWidth - document.documentElement.clientWidth",
        );
        assert.ok(overflow <= 2, `${profile}: ${width}dp overflows horizontally by ${overflow}px`);
        sweep.push({ width, overflow });
      }
      await emulate(page, { ...PROFILES[profile], width: 844, height: 390 });
      await sleep(600);
      const landscape = await page.evaluate(`(() => ({
        players: document.querySelectorAll('iframe[src*=youtube]').length,
        src: document.querySelector('iframe[src*=youtube]')?.getAttribute('src') || '',
        mark: window.__ikhMark,
      }))()`);
      assert.equal(landscape.players, 1, `${profile}: rotation duplicated the player`);
      assert.equal(landscape.src, before, `${profile}: rotation reloaded the video`);
      assert.equal(landscape.mark, "alive", `${profile}: rotation reloaded the document`);
      steps.push({ step: "viewports", sweep, landscape: true });
      await emulate(page, PROFILES[profile]);
    }

    assert.equal(await page.evaluate("window.__ikhMark"), "alive");
    return { profile, ok: true, steps };
  } finally {
    await browser.close();
  }
}

const report = [];
for (const profile of Object.keys(PROFILES)) {
  const started = Date.now();
  try {
    const result = await runProfile(profile);
    report.push({ ...result, ms: Date.now() - started });
    console.log(`PASS ${profile} ${Date.now() - started}ms`);
  } catch (error) {
    report.push({ profile, ok: false, error: String(error), ms: Date.now() - started });
    console.error(`FAIL ${profile}: ${error}`);
  }
}
console.log(JSON.stringify(report, null, 2));
if (report.some((item) => !item.ok)) process.exit(1);
