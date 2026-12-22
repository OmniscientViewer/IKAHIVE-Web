import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { emulate, launchBrowser, UA } from "./chrome-cdp.mjs";

const BASE = process.env.IKAHIVE_BASE_URL || "http://localhost:3000";
const outDir = path.resolve(import.meta.dirname, "results");
mkdirSync(outDir, { recursive: true });

async function measure(profile) {
  const browser = await launchBrowser();
  const { page } = browser;
  const requests = [];
  page.on("Network.responseReceived", (params) => {
    requests.push({
      url: params.response?.url || "",
      mime: params.response?.mimeType || "",
      encoded: params.response?.encodedDataLength || 0,
      status: params.response?.status || 0,
    });
  });
  try {
    if (profile === "pc") await emulate(page, { width: 1440, height: 900, mobile: false, userAgent: UA.pc });
    else if (profile === "android") await emulate(page, { width: 390, height: 844, mobile: true, userAgent: UA.androidApp });
    else await emulate(page, { width: 390, height: 844, mobile: true, userAgent: UA.mobile });

    const navStart = Date.now();
    await page.goto(BASE);
    await page.waitFor("document.querySelectorAll('.video-card, .archive-list-card').length > 0", 30000);
    const firstRenderMs = Date.now() - navStart;
    const home = await page.evaluate(`(() => ({
      nodes: document.getElementsByTagName('*').length,
      cards: document.querySelectorAll('.video-card, .archive-list-card').length,
      heap: performance.memory ? performance.memory.usedJSHeapSize : null,
    }))()`);

    const playStart = Date.now();
    await page.evaluate(`document.querySelector('.video-card button, .archive-list-card button')?.click()`);
    await page.waitFor("Boolean(document.querySelector('iframe[src*=\"youtube\"]'))", 15000);
    const playMs = Date.now() - playStart;
    const watch = await page.evaluate(`(() => ({
      nodes: document.getElementsByTagName('*').length,
      playlist: Boolean([...document.querySelectorAll('p')].some((el) => el.textContent === '연속 재생')),
      heap: performance.memory ? performance.memory.usedJSHeapSize : null,
      android: document.querySelector('.mobile-shell')?.getAttribute('data-android-app') || '',
    }))()`);

    const metrics = await page.send("Performance.getMetrics");
    const metricMap = Object.fromEntries((metrics.metrics || []).map((item) => [item.name, item.value]));
    const encoded = requests.reduce((sum, item) => sum + (item.encoded || 0), 0);
    const duplicates = Object.entries(
      requests.reduce((acc, item) => {
        acc[item.url] = (acc[item.url] || 0) + 1;
        return acc;
      }, {}),
    )
      .filter(([, count]) => count > 1)
      .map(([url, count]) => ({ url, count }));

    return {
      profile,
      firstRenderMs,
      playMs,
      home,
      watch,
      jsHeapUsed: metricMap.JSHeapUsedSize ?? null,
      documents: metricMap.Documents ?? null,
      nodesMetric: metricMap.Nodes ?? null,
      requestCount: requests.length,
      encodedBytes: encoded,
      duplicateRequests: duplicates.slice(0, 20),
    };
  } finally {
    await browser.close();
  }
}

const report = {
  measuredAt: new Date().toISOString(),
  base: BASE,
  profiles: [],
};
for (const profile of ["pc", "mobile", "android"]) {
  report.profiles.push(await measure(profile));
}
const file = path.join(outDir, `baseline-${Date.now()}.json`);
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(file);
console.log(JSON.stringify(report, null, 2));
