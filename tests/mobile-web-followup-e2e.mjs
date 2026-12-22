import assert from "node:assert/strict";
import { launchBrowser, emulate, UA } from "./chrome-cdp.mjs";

const base = process.env.IKAHIVE_BASE_URL || "http://localhost:3000";
const browser = await launchBrowser();
const { page } = browser;
const exceptions = [];
page.on("Runtime.exceptionThrown", (event) => exceptions.push(event.exceptionDetails?.exception?.description || event.exceptionDetails?.text));
const wait = (expression) => page.waitFor(expression);
const click = async (selector) => {
  await wait(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
  await page.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
};
const label = (name) => `button[aria-label="${name}"]`;
const tab = async (name) => {
  await click(`[role=tab][data-tab="${name}"]`);
  await wait(`document.querySelector('[role=tab][data-tab="${name}"]')?.getAttribute('aria-selected') === 'true'`);
};
const iframe = 'iframe[src*="youtube"]';
const mini = '[data-ikahive-mini]';
const geometry = () => page.evaluate(`(() => { const r = document.querySelector('${mini}')?.getBoundingClientRect(); return r ? {x:r.x,y:r.y,w:r.width,h:r.height} : null; })()`);
const touch = (type, points) => page.send("Input.dispatchTouchEvent", { type, touchPoints: points });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function home(userAgent, mobile = true) {
  await emulate(page, { width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile, userAgent });
  await page.goto(base);
  await wait("document.querySelectorAll('.archive-list-card, .video-card').length > 0");
  await delay(500);
}
async function openVideo() {
  await click(".archive-list-card button");
  await wait(`Boolean(document.querySelector('${iframe}'))`);
  await page.evaluate(`void (window.__followupIframe=document.querySelector('${iframe}'))`);
}
async function sameIframe() {
  assert.equal(await page.evaluate(`window.__followupIframe === document.querySelector('${iframe}')`), true);
}
try {
  await home(UA.mobile);
  await wait("Boolean(document.querySelector('.mobile-shell:not([data-android-app])'))");
  await page.evaluate("[...document.querySelectorAll('.mobile-group-panels .group-tile')].find(e=>e.textContent.includes('IVE')).click()");
  await wait("Boolean(document.querySelector('.mobile-web-selection'))");
  await page.evaluate("[...document.querySelectorAll('.mobile-group-panels .member-pill')].find(e=>e.textContent.includes('안유진')).click()");
  await wait("Boolean(document.querySelector('.mobile-web-selection button[aria-label=\"안유진 선택 해제\"]'))");
  const member = await page.evaluate("(() => {const e=[...document.querySelectorAll('.member-pill[aria-pressed=true]')].find(e=>e.textContent.includes('안유진'));return e&&{height:e.getBoundingClientRect().height,mark:getComputedStyle(e.querySelector('.member-dot'),'::after').content};})()");
  assert.ok(member && member.height >= 44 && member.mark !== 'none');
  await openVideo();
  await click(label("미니 플레이어"));
  await wait(`Boolean(document.querySelector('${mini}'))`);
  await delay(1000);
  await sameIframe();
  const initial = await geometry();
  assert.ok(initial.w >= 224 && initial.w <= 310, JSON.stringify(initial));
  await click(label("미니 플레이어 크기 늘리기"));
  await delay(200);
  const larger = await geometry();
  assert.ok(larger.w > initial.w);
  // A real touch drag on the dedicated drag handle, entirely outside the iframe.
  const drag = await page.evaluate("(() => {const r=document.querySelector('[data-mini-drag]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  await touch("touchStart", [{...drag,id:1}]);
  await touch("touchMove", [{x:drag.x-70,y:drag.y-120,id:1}]);
  await touch("touchEnd", []);
  await delay(200);
  const moved = await geometry();
  assert.ok(moved.y < larger.y-50, JSON.stringify({larger,moved}));
  // Pinch on the independent toolbar; two touch points never cover video controls.
  const p = await page.evaluate("(() => {const r=document.querySelector('.mobile-mini-toolbar').getBoundingClientRect();return {x:r.x,y:r.y+24};})()");
  await touch("touchStart", [{x:p.x+40,y:p.y,id:1},{x:p.x+140,y:p.y,id:2}]);
  await touch("touchMove", [{x:p.x+60,y:p.y,id:1},{x:p.x+120,y:p.y,id:2}]);
  await touch("touchEnd", []);
  await delay(200);
  const pinched = await geometry();
  assert.ok(pinched.w < moved.w, JSON.stringify({moved,pinched}));
  await sameIframe();
  for (let i=0; i<10; i++) {
    await click(label("플레이어 크게 보기"));
    await wait(`!document.querySelector('${mini}')`);
    await sameIframe();
    await click(label("미니 플레이어"));
    await wait(`Boolean(document.querySelector('${mini}'))`);
    await sameIframe();
  }
  const restored = await geometry();
  assert.ok(Math.abs(restored.w-pinched.w)<2, JSON.stringify({restored,pinched}));
  await emulate(page,{width:844,height:390,mobile:true,userAgent:UA.mobile});
  await delay(250);
  const rotated = await geometry();
  if (rotated) assert.ok(rotated.x >= 0 && rotated.y >= 0 && rotated.x+rotated.w <= 844 && rotated.y+rotated.h <= 390);
  await sameIframe();
  await emulate(page,{width:390,height:844,mobile:true,userAgent:UA.mobile});
  await delay(250);
  await click(label("플레이어 닫기"));
  await tab("shorts");
  await openVideo();
  await click(label("미니 플레이어"));
  await wait(`Boolean(document.querySelector('${mini}'))`);
  await sameIframe();
  const short = await geometry();
  assert.ok(short.h > short.w);
  await click(label("플레이어 닫기"));
  console.log("PASS mobile web", JSON.stringify({member,initial,larger,moved,pinched,restored,rotated,short}));
  await home(UA.androidApp);
  await wait("Boolean(document.querySelector('.mobile-shell[data-android-app=\"1\"]'))");
  await openVideo();
  assert.equal(await page.evaluate("Boolean(document.querySelector('button[aria-label=\"미니 플레이어\"],.mobile-web-selection'))"), false);
  console.log("PASS Android UA isolation (web only)");
  await home(UA.pc,false);
  await wait("!document.querySelector('.mobile-shell') && Boolean(document.querySelector('.video-card'))");
  assert.equal(await page.evaluate("Boolean(document.querySelector('.mobile-shell'))"), false);
  console.log("PASS PC layout isolation");
  assert.deepEqual(exceptions, []);
} finally {
  await browser.close();
}
