import assert from "node:assert/strict";
import { emulate, launchBrowser, UA } from "./chrome-cdp.mjs";

const BASE = process.env.IKAHIVE_BASE_URL || "http://localhost:3000";
const PHASE1 = process.env.IKAHIVE_PHASE1 !== "0";

async function openHome(page, profile) {
  if (profile === "pc") {
    await emulate(page, { width: 1440, height: 900, mobile: false, userAgent: UA.pc });
  } else if (profile === "android") {
    await emulate(page, { width: 390, height: 844, mobile: true, userAgent: UA.androidApp });
  } else {
    await emulate(page, { width: 390, height: 844, mobile: true, userAgent: UA.mobile });
  }
  await page.goto(BASE);
  // Keep the regression selectors deterministic: the UI follows the browser
  // locale by default, and this suite drives the Korean labels.
  await page.evaluate(`localStorage.setItem('ikahive.ui.language.v1','ko'); location.reload()`);
  await page.waitFor("Boolean(document.querySelector('[role=tab][data-tab=contents]'))", 30000);
  await page.waitFor(
    "Boolean(document.querySelector('.video-card, .archive-list-card, .mobile-shell, [data-tab=awards]'))",
    30000,
  );
}

async function clickTab(page, id) {
  await page.evaluate(`document.querySelector('[role=tab][data-tab="${id}"]')?.click()`);
  await page.waitFor(`document.querySelector('[role=tab][data-tab="${id}"]')?.getAttribute('aria-selected') === 'true'`);
}

async function snapshot(page) {
  return page.evaluate(`(() => {
    const cards = document.querySelectorAll('.video-card, .archive-list-card').length;
    const tabs = [...document.querySelectorAll('[role=tab][data-tab]')].map((el) => el.getAttribute('data-tab'));
    return {
      title: document.title,
      cards,
      tabs,
      nodes: document.getElementsByTagName('*').length,
      playlist: Boolean([...document.querySelectorAll('p')].some((el) => el.textContent === '연속 재생')),
      iframe: document.querySelector('iframe[src*="youtube"]')?.getAttribute('src') || '',
      android: document.querySelector('.mobile-shell')?.getAttribute('data-android-app') || '',
      mobile: Boolean(document.querySelector('.mobile-shell')),
      pager: Boolean(document.querySelector('nav[aria-label="페이지"]')),
      body: document.body?.innerText?.slice(0, 200) || '',
    };
  })()`);
}

async function runProfile(profile) {
  const browser = await launchBrowser();
  const { page } = browser;
  const results = [];
  try {
    await openHome(page, profile);
    const home = await snapshot(page);
    assert.deepEqual(home.tabs, ["contents", "shorts", "live", "fan", "awards"]);
    results.push({ step: "home", ...home });

    for (const tab of ["contents", "shorts", "live", "fan", "awards"]) {
      await clickTab(page, tab);
      await page.waitFor("document.body.innerText.length > 20");
      const state = await snapshot(page);
      assert.equal(state.tabs.includes(tab), true);
      if (tab === "contents" || tab === "shorts" || tab === "live") {
        assert.ok(state.cards > 0, `${profile} ${tab} rendered no cards`);
        if (tab === "shorts") assert.ok(state.cards <= 24, `${profile} shorts exceeded page size`);
        else assert.ok(state.cards <= 30, `${profile} ${tab} exceeded page size`);
      }
      results.push({ step: `tab:${tab}`, cards: state.cards, nodes: state.nodes, pager: state.pager });
      if (tab === "live") {
        // The merged shelf lists both platforms; the filter narrows it without
        // losing the second platform's rows.
        const platforms = await page.evaluate(`(() => {
          const pills = [...document.querySelectorAll('[aria-label="라이브 플랫폼"] button, .content-bucket-pill')].map((el) => (el.textContent || '').trim());
          return ['All', 'YouTube Live', 'Berriz Live'].every((label) => pills.includes(label));
        })()`);
        assert.equal(platforms, true, `${profile} live platform filter missing`);
        const youtubeOnly = await page.evaluate(`(() => {
          const button = [...document.querySelectorAll('button')].find((el) => (el.textContent || '').trim() === 'YouTube Live');
          button?.click();
          return Boolean(button);
        })()`);
        assert.equal(youtubeOnly, true, `${profile} live platform filter not clickable`);
        await page.waitFor("document.body.innerText.length > 20");
        const filtered = await snapshot(page);
        assert.ok(filtered.cards > 0, `${profile} youtube filter rendered no cards`);
        results.push({ step: "tab:live:youtube", cards: filtered.cards, nodes: filtered.nodes });
        await page.evaluate(`[...document.querySelectorAll('button')].find((el) => (el.textContent || '').trim() === 'All')?.click()`);
      }
    }

    await clickTab(page, "contents");
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0");
    const beforeGroup = await snapshot(page);
    await page.evaluate(`(() => {
      const buttons = [...document.querySelectorAll('button')];
      const ive = buttons.find((el) => (el.textContent || '').includes('IVE') && (el.textContent || '').includes('●') || (el.getAttribute('aria-label') || '') === 'IVE');
      const header = [...document.querySelectorAll('button, [role=button]')].find((el) => /^\\s*●?\\s*IVE\\s*$/.test((el.textContent || '').replace(/\\s+/g, ' ')));
      (header || ive)?.click();
    })()`);
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0");
    const afterGroup = await snapshot(page);
    results.push({ step: "group-ive", before: beforeGroup.cards, after: afterGroup.cards });

    await page.evaluate(`(() => {
      const member = [...document.querySelectorAll('button')].find((el) => (el.textContent || '').trim() === '안유진');
      member?.click();
    })()`);
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length >= 0");
    const afterMember = await snapshot(page);
    results.push({ step: "member-yujin", cards: afterMember.cards });

    if (profile === "pc") {
      await page.evaluate(`document.querySelector('button[aria-label="검색"]')?.click()`);
      await page.waitFor("Boolean(document.querySelector('input'))");
      await page.evaluate(`(() => {
        const input = document.querySelector('input');
        if (!input) return;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        setter?.call(input, '안유진');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
    } else {
      await page.evaluate(`document.querySelector('button[aria-label="검색"]')?.click()`);
      await page.waitFor("Boolean(document.querySelector('input'))");
      await page.evaluate(`(() => {
        const input = document.querySelector('input');
        if (!input) return;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        setter?.call(input, '안유진');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
    const searched = await snapshot(page);
    results.push({ step: "search", cards: searched.cards });

    await clickTab(page, "contents");
    await page.evaluate(`document.querySelector('button[aria-label="검색 닫기"]')?.click()`);
    await page.waitFor("Boolean(document.querySelector('nav[aria-label=\"페이지\"] button[aria-label=\"2페이지\"], nav[aria-label=\"페이지\"] button[aria-label=\"다음 페이지\"]'))");
    const page1 = await snapshot(page);
    await page.evaluate(`document.querySelector('nav[aria-label="페이지"] button[aria-label="2페이지"], nav[aria-label="페이지"] button[aria-label="다음 페이지"]')?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const page2 = await snapshot(page);
    assert.ok(page2.cards > 0);
    results.push({ step: "pagination", page1: page1.cards, page2: page2.cards });

    await page.evaluate(`document.querySelector('.video-card button, .archive-list-card button')?.click()`);
    await page.waitFor("Boolean(document.querySelector('iframe[src*=\"youtube\"]'))", 15000);
    const playing = await snapshot(page);
    assert.match(playing.iframe, /autoplay=1/);
    assert.match(playing.iframe, /loop=0|rel=0/);
    results.push({
      step: "playback",
      nodes: playing.nodes,
      playlist: playing.playlist,
      iframe: playing.iframe.slice(0, 120),
    });

    if (profile !== "pc") {
      if (PHASE1) {
        assert.equal(playing.playlist, false, `${profile} watch view still rendered continuous playlist`);
        assert.ok(playing.nodes < 1500, `${profile} watch DOM ${playing.nodes} exceeded ceiling`);
      }
      if (profile === "android") {
        assert.equal(playing.android, "1");
        assert.equal(playing.playlist, false);
      }
    }

    return { profile, ok: true, results };
  } finally {
    await browser.close();
  }
}

const profiles = ["pc", "mobile", "android"];
const report = [];
for (const profile of profiles) {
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
