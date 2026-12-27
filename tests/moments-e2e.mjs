import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { emulate, launchBrowser, UA } from "./chrome-cdp.mjs";

const BASE = process.env.IKAHIVE_BASE_URL || "http://localhost:12000";
const OUT = path.resolve(".agent_tmp/moments-evidence");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const errors = [];

const PROFILES = {
  pc: { width: 1440, height: 900, mobile: false, userAgent: UA.pc },
  mobile: { width: 390, height: 844, mobile: true, userAgent: UA.mobile },
};

async function shot(page, name) {
  mkdirSync(OUT, { recursive: true });
  const result = await page.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(result.data, "base64"));
}

function ok(name, detail = "") {
  results.push({ name, detail });
  console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
}

async function clickText(page, selector, text) {
  const hit = await page.evaluate(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((el) => (el.textContent || '').replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(text)}));
    if (!node) return false;
    node.click();
    return true;
  })()`);
  assert.ok(hit, `could not click ${selector} "${text}"`);
}

async function clickSelector(page, selector) {
  const hit = await page.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return false;
    node.click();
    return true;
  })()`);
  assert.ok(hit, `could not click ${selector}`);
}

async function boot(page, profile) {
  await emulate(page, PROFILES[profile]);
  await page.send("Page.enable");
  await page.goto(`${BASE}/moments`);
  await page.waitFor("document.querySelectorAll('.moments-card').length > 0", 30000);
  await page.waitFor("document.documentElement.getAttribute('data-moments-ready') === '1'", 30000);
  await page.evaluate("window.scrollTo(0, 0)");
}

async function runPc(page) {
  await boot(page, "pc");
  const snap = await page.evaluate(`(() => {
    const panes = [...document.querySelectorAll('.moments-hero-pane')];
    return {
      panes: panes.map((pane) => ({ group: pane.dataset.group, width: pane.getBoundingClientRect().width, expanded: pane.dataset.expanded })),
      active: document.querySelector('.moments-hero')?.dataset.activeGroup,
      cards: document.querySelectorAll('.moments-card').length,
      columns: getComputedStyle(document.querySelector('.moments-grid')).columnCount,
      searchPlaceholder: document.querySelector('.moments-search input')?.getAttribute('placeholder'),
      title: document.title,
    };
  })()`);
  assert.equal(snap.active, "all");
  assert.equal(snap.panes.length, 2);
  assert.ok(Math.abs(snap.panes[0].width - snap.panes[1].width) < 3, "split hero must start 50/50");
  assert.equal(snap.cards, 27);
  assert.equal(snap.searchPlaceholder, "", "search box must start blank");
  assert.match(snap.title, /IKAHIVE Moments/);
  ok("PC split hero is 50/50 with a blank search box", `cards=${snap.cards} columns=${snap.columns}`);
  await shot(page, "pc-01-hero");

  await clickSelector(page, '.moments-hero-pane[data-group="IVE"]');
  await page.waitFor("document.querySelector('.moments-hero')?.dataset.activeGroup === 'IVE'");
  await page.evaluate("window.scrollTo(0, 0)");
  await sleep(700);
  const expanded = await page.evaluate(`(() => {
    const panes = [...document.querySelectorAll('.moments-hero-pane')];
    return {
      widths: panes.map((pane) => pane.getBoundingClientRect().width),
      active: document.querySelector('.moments-hero')?.dataset.activeGroup,
      cards: document.querySelectorAll('.moments-card').length,
      groups: [...new Set([...document.querySelectorAll('.moments-card')].map((card) => card.dataset.group))],
      path: location.pathname,
    };
  })()`);
  assert.equal(expanded.active, "IVE");
  assert.ok(expanded.widths[0] > expanded.widths[1] * 2, `IVE pane must expand: ${expanded.widths}`);
  assert.ok(expanded.cards > 0 && expanded.cards < 27);
  assert.deepEqual(expanded.groups, ["IVE"]);
  assert.equal(expanded.path, "/moments/IVE");
  ok("Selecting IVE expands that pane and filters the archive", `widths=${expanded.widths.map(Math.round).join("/")} cards=${expanded.cards}`);
  await shot(page, "pc-02-ive-expanded");

  await clickText(page, ".moments-chip--member", "장원영");
  await page.waitFor("document.querySelector('.moments-chip--member.is-active')?.textContent.includes('장원영')");
  const memberView = await page.evaluate(`(() => ({
    cards: document.querySelectorAll('.moments-card').length,
    tagged: [...document.querySelectorAll('.moments-card')].every((card) => (card.textContent || '').includes('장원영')),
    path: location.pathname + location.search,
  }))()`);
  assert.ok(memberView.cards > 0 && memberView.cards < expanded.cards);
  assert.ok(memberView.tagged);
  assert.match(memberView.path, /member=/);
  ok("Member chip filters to 장원영 and is shareable in the URL", `cards=${memberView.cards}`);

  await clickText(page, ".moments-chip--reset", "필터 초기화");
  await page.waitFor("document.querySelectorAll('.moments-card').length === 27");

  await clickText(page, ".moments-chip--source", "X");
  await page.waitFor("document.querySelectorAll('.moments-card').length === 8");
  const sourceView = await page.evaluate(`(() => {
    const cards = [...document.querySelectorAll('.moments-card')];
    return { count: cards.length, sources: [...new Set(cards.map((card) => card.querySelector('.moments-card-source')?.textContent?.trim()))] };
  })()`);
  assert.equal(sourceView.count, 8);
  assert.deepEqual(sourceView.sources, ["X"]);
  ok("Source filter keeps only X posts", `cards=${sourceView.count}`);
  await clickText(page, ".moments-chip--reset", "필터 초기화");
  await page.waitFor("document.querySelectorAll('.moments-card').length === 27");

  await page.evaluate(`(() => {
    const input = document.querySelector('.moments-search input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '키야');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.waitFor("document.querySelectorAll('.moments-card').length > 0 && document.querySelectorAll('.moments-card').length < 27");
  const koSearch = await page.evaluate("document.querySelectorAll('.moments-card').length");
  await page.evaluate(`(() => {
    const input = document.querySelector('.moments-search input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'Wonyoung');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.waitFor("[...document.querySelectorAll('.moments-card')].every((card) => (card.textContent || '').includes('장원영'))");
  const enSearch = await page.evaluate("document.querySelectorAll('.moments-card').length");
  assert.ok(koSearch > 0 && enSearch > 0);
  ok("Korean and English member search both resolve", `키야=${koSearch} Wonyoung=${enSearch}`);
  await page.evaluate(`(() => {
    const input = document.querySelector('.moments-search input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.waitFor("document.querySelectorAll('.moments-card').length === 27");

  const themeBefore = await page.evaluate("document.documentElement.getAttribute('data-moments-theme')");
  await clickSelector(page, ".moments-header-tools .moments-icon-btn");
  await page.waitFor(`document.documentElement.getAttribute('data-moments-theme') !== ${JSON.stringify(themeBefore)}`);
  const themeAfter = await page.evaluate("document.documentElement.getAttribute('data-moments-theme')");
  await clickSelector(page, ".moments-header-tools .moments-icon-btn");
  await page.waitFor(`document.documentElement.getAttribute('data-moments-theme') === ${JSON.stringify(themeBefore)}`);
  ok("Theme toggle flips light and dark", `${themeBefore} → ${themeAfter}`);

  await clickText(page, ".moments-locale-btn", "English");
  await page.waitFor("document.querySelector('.moments-filter-toggle')?.textContent.includes('Open filters')");
  const english = await page.evaluate(`(() => ({
    label: document.querySelector('.moments-brand .moments-eyebrow')?.textContent,
    search: document.querySelector('.moments-search input')?.getAttribute('aria-label'),
    chip: document.querySelector('.moments-chip--member')?.textContent,
  }))()`);
  assert.match(english.label || "", /photo archive/i);
  await clickText(page, ".moments-locale-btn", "한국어");
  await page.waitFor("document.querySelector('.moments-filter-toggle')?.textContent.includes('필터 열기')");
  ok("Language switch renders the English dictionary", english.search || "");

  await page.evaluate("window.scrollTo(0, 0)");
  await clickSelector(page, '.moments-card-open');
  await page.waitFor("Boolean(document.querySelector('.moments-viewer'))");
  await page.waitFor("document.querySelector('.moments-viewer-stage img')?.naturalWidth > 0", 15000);
  const viewer = await page.evaluate(`(() => {
    const image = document.querySelector('.moments-viewer-stage img');
    const src = image?.getAttribute('src') || '';
    return {
      counter: document.querySelector('.moments-viewer-counter')?.textContent,
      src,
      naturalWidth: image?.naturalWidth || 0,
      poster: Boolean(document.querySelector('.moments-viewer-strip')),
      quality: document.querySelector('.moments-quality')?.textContent || '',
      dimension: document.querySelector('.moments-viewer-file dd')?.textContent || '',
    };
  })()`);
  assert.match(viewer.counter, /^1 \/ \d+$/);
  assert.match(viewer.src, /\/moments-media\/.*\/original-/);
  assert.ok(viewer.naturalWidth > 0, "original image must load");
  assert.ok(viewer.poster);
  assert.match(viewer.quality, /원본 화질/);
  assert.match(viewer.dimension, /1200/);
  ok("Viewer opens the original file, not the thumbnail", `${viewer.src} ${viewer.dimension}`);
  await shot(page, "pc-03-viewer");

  await page.evaluate("document.querySelector('.moments-viewer-arrow--next')?.click()");
  await page.waitFor("document.querySelector('.moments-viewer-counter')?.textContent.startsWith('2 /')");
  await page.evaluate("document.querySelectorAll('.moments-viewer-actions .moments-icon-btn')[1]?.click()");
  await page.waitFor("document.querySelector('.moments-viewer-stage img')?.style.getPropertyValue('--zoom') === '1.5'");
  await page.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await page.waitFor("!document.querySelector('.moments-viewer')");
  ok("Slideshow advances, zoom applies, Escape closes");

  await clickSelector(page, ".moments-policy-btn");
  await page.waitFor("Boolean(document.querySelector('.moments-modal-panel'))");
  const policy = await page.evaluate(`(() => ({
    grants: document.querySelectorAll('.moments-policy-row:not(.moments-policy-row--head)').length,
    active: document.querySelectorAll('.moments-grant-status.is-active').length,
    pending: document.querySelectorAll('.moments-grant-status.is-pending-review').length,
    sources: document.querySelectorAll('.moments-policy-source').length,
    mode: document.querySelector('.moments-mode-banner')?.textContent || '',
  }))()`);
  assert.equal(policy.sources, 3);
  assert.equal(policy.grants, 12);
  assert.equal(policy.pending, 6);
  assert.match(policy.mode, /Preview/);
  ok("Policy panel lists 12 grants, 3 sources and the preview mode", `active=${policy.active} pending=${policy.pending}`);
  await shot(page, "pc-04-policy");
  await page.evaluate("document.querySelector('.moments-modal-panel .moments-modal-head .moments-icon-btn')?.click()");
  await page.waitFor("!document.querySelector('.moments-modal-panel')");

  const version = await page.evaluate("fetch('/moments-version.json').then((response) => response.json())");
  const snapshot = await page.evaluate("fetch('/moments-snapshot.json').then((response) => response.json())");
  assert.equal(version.version, snapshot.version);
  assert.equal(version.posts, 27);
  assert.equal(snapshot.files.photos.posts.length, 27);
  ok("Version file and snapshot agree", version.version);
}

async function runMobile(page) {
  await boot(page, "mobile");
  const layout = await page.evaluate(`(() => {
    const style = getComputedStyle(document.querySelector('.moments-hero'));
    return {
      columns: style.gridTemplateColumns.split(' ').length,
      rows: style.gridTemplateRows.split(' ').length,
      filterVisible: getComputedStyle(document.querySelector('.moments-filters')).display,
      menuVisible: getComputedStyle(document.querySelector('.moments-menu-btn')).display,
      columnsGrid: getComputedStyle(document.querySelector('.moments-grid')).columnCount,
    };
  })()`);
  assert.equal(layout.columns, 1, "hero must stack on mobile");
  assert.ok(layout.rows >= 2);
  assert.equal(layout.filterVisible, "none", "filters collapse behind the button on mobile");
  assert.notEqual(layout.menuVisible, "none");
  assert.equal(layout.columnsGrid, "2");
  ok("Mobile stacks the hero, keeps 2 grid columns and hides filters", JSON.stringify(layout));
  await shot(page, "mobile-01-hero");

  await clickSelector(page, ".moments-filter-toggle");
  await page.waitFor("document.querySelector('.moments-filters')?.classList.contains('is-open')");
  await clickText(page, ".moments-chip--source", "Berriz");
  await page.waitFor("document.querySelectorAll('.moments-card').length === 6");
  ok("Mobile filter drawer applies the Berriz source filter", "cards=6");
  await shot(page, "mobile-02-filters");

  await clickSelector(page, ".moments-menu-btn");
  await page.waitFor("Boolean(document.querySelector('.moments-drawer-nav'))");
  const menu = await page.evaluate(`(() => ({
    links: [...document.querySelectorAll('.moments-drawer-nav a')].map((a) => a.getAttribute('href')),
    themeRow: document.querySelectorAll('.moments-drawer-row').length,
  }))()`);
  assert.deepEqual(menu.links, ["/moments", "/moments/IVE", "/moments/KiiiKiii"]);
  assert.ok(menu.themeRow >= 3);
  ok("Mobile menu exposes all groups, theme, language and policy");
  await shot(page, "mobile-03-menu");
  await page.evaluate("document.querySelector('.moments-drawer-panel .moments-modal-head .moments-icon-btn')?.click()");
  await page.waitFor("!document.querySelector('.moments-drawer-nav')");

  await page.goto(`${BASE}/moments/KiiiKiii`);
  await page.waitFor("document.querySelector('.moments-hero')?.dataset.activeGroup === 'KiiiKiii'");
  await page.waitFor("document.querySelectorAll('.moments-card').length === 14");
  const group = await page.evaluate(`(() => ({
    groups: [...new Set([...document.querySelectorAll('.moments-card')].map((card) => card.dataset.group))],
    active: document.querySelector('.moments-hero')?.dataset.activeGroup,
    title: document.title,
  }))()`);
  assert.deepEqual(group.groups, ["KiiiKiii"]);
  assert.match(group.title, /KiiiKiii/);
  ok("Group page /moments/KiiiKiii loads with its own archive", group.title);

  await clickSelector(page, ".moments-card-open");
  await page.waitFor("Boolean(document.querySelector('.moments-viewer'))");
  await page.waitFor("document.querySelector('.moments-viewer-stage img')?.naturalWidth > 0", 15000);
  const mobileViewer = await page.evaluate(`(() => {
    const image = document.querySelector('.moments-viewer-stage img');
    return {
      width: image?.getBoundingClientRect().width || 0,
      viewport: window.innerWidth,
      fits: image ? image.getBoundingClientRect().right <= window.innerWidth + 1 : false,
    };
  })()`);
  assert.ok(mobileViewer.width > 100);
  assert.ok(mobileViewer.fits, "viewer image must fit the phone width");
  ok("Mobile viewer fits the screen", `${Math.round(mobileViewer.width)}px of ${mobileViewer.viewport}px`);
  await shot(page, "mobile-04-viewer");
}

async function main() {
  for (const profile of ["pc", "mobile"]) {
    const browser = await launchBrowser();
    const { page } = browser;
    page.on("Runtime.exceptionThrown", (params) => errors.push(params?.exceptionDetails?.text || "exception"));
    page.on("Runtime.consoleAPICalled", (params) => {
      if (params?.type === "error") errors.push((params.args || []).map((arg) => arg.value ?? arg.description ?? "").join(" "));
    });
    try {
      if (profile === "pc") await runPc(page);
      else await runMobile(page);
    } finally {
      await browser.close();
    }
  }
  if (errors.length) {
    console.error("console/runtime errors:", errors.slice(0, 10));
    throw new Error(`${errors.length} runtime error(s)`);
  }
  console.log(`\n${results.length} browser checks passed. Screenshots: ${path.relative(process.cwd(), OUT)}`);
}

main().catch((error) => {
  console.error("MOMENTS E2E FAILED:", error.message);
  process.exit(1);
});
