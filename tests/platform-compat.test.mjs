import test from "node:test";
import { shouldShowAppGuide } from "../app/mobile-web-policy.ts";
import assert from "node:assert/strict";
import { detectAndroidApp, detectPhoneView, watchPlatform, watchLandscape, watchElementSize } from "../app/platform.ts";
import { readStoredText, writeStoredText, readStoredJson, writeStoredJson, storedStrings, storedTimestamps, storedProgress, newLocalId } from "../app/browser-storage.ts";
import { attachMediaSession } from "../app/media-session.ts";
import { lockBodyScroll } from "../app/scroll-lock.ts";

function events() {
  const listeners = new Map();
  return {
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
    emit(name) { for (const fn of listeners.get(name) ?? []) fn(); },
    count(name) { return listeners.get(name)?.size ?? 0; },
  };
}

function media(matches, legacy = false) {
  const e = events();
  return legacy ? {
    matches, addListener: fn => e.addEventListener("change", fn),
    removeListener: fn => e.removeEventListener("change", fn),
    emit: () => e.emit("change"), count: () => e.count("change"),
  } : { matches, ...e };
}

function browser(userAgent = "", extra = {}) {
  return { navigator: { userAgent, platform: "Win32", maxTouchPoints: 0 },
    innerWidth: 400, innerHeight: 800, ...events(), ...extra };
}

test("platform detection preserves PC, mobile web, iPad and frozen Android UA without matchMedia", () => {
  assert.equal(detectPhoneView(browser("Chrome")), false);
  assert.equal(detectPhoneView(browser("Mozilla Android Mobile")), true);
  assert.equal(detectAndroidApp(browser("Chrome IKAHIVE-Android/1.2")), true);
  assert.equal(detectPhoneView(browser("Chrome IKAHIVE-Android/1.2")), true);
  assert.equal(detectAndroidApp(browser("Mozilla Android Mobile")), false);
  assert.equal(detectPhoneView(browser("", { navigator: { platform: "MacIntel", maxTouchPoints: 5 } })), true);
  assert.equal(detectPhoneView(browser("Chrome", { matchMedia() { throw Error("unsupported"); } })), false);
});

test("platform observer syncs modern media changes and releases all subscriptions", () => {
  const coarse = media(false), hover = media(true);
  const win = browser("Chrome", { matchMedia: q => q.includes("coarse") ? coarse : hover });
  const states = [];
  const stop = watchPlatform((...state) => states.push(state), win);
  assert.deepEqual(states, [[false, false]]);
  coarse.matches = true;
  coarse.emit("change");
  assert.deepEqual(states.at(-1), [true, false]);
  assert.equal(win.count("orientationchange"), 1);
  stop();
  assert.equal(coarse.count("change"), 0);
  assert.equal(hover.count("change"), 0);
  assert.equal(win.count("orientationchange"), 0);
});

test("legacy media listeners remain usable", () => {
  const coarse = media(true, true), hover = media(true, true);
  const win = browser("Chrome", { matchMedia: q => q.includes("coarse") ? coarse : hover });
  const states = [];
  const stop = watchPlatform((...state) => states.push(state), win);
  assert.deepEqual(states.at(-1), [true, false]);
  hover.matches = false;
  hover.emit();
  assert.deepEqual(states.at(-1), [false, false]);
  stop();
  assert.equal(coarse.count(), 0);
  assert.equal(hover.count(), 0);
});

test("missing media subscriptions use resize events and clean up", () => {
  const win = browser("IKAHIVE-Android/1.2");
  const states = [];
  const stop = watchPlatform((...state) => states.push(state), win);
  assert.deepEqual(states.at(-1), [true, true]);
  win.emit("resize");
  assert.equal(states.length, 2);
  stop();
  assert.equal(win.count("resize"), 0);
});

test("orientation fallback tracks viewport dimensions", () => {
  const win = browser();
  const states = [];
  const stop = watchLandscape(value => states.push(value), win);
  win.innerWidth = 900;
  win.emit("orientationchange");
  assert.deepEqual(states, [false, true]);
  stop();
  assert.equal(win.count("orientationchange"), 0);
  assert.equal(win.count("resize"), 0);
});

test("header sizing observes and disconnects when ResizeObserver works", () => {
  let attached, disconnected = false, calls = 0;
  const win = browser("", { ResizeObserver: class {
    observe(node) { attached = node; }
    disconnect() { disconnected = true; }
  } });
  const node = {};
  const stop = watchElementSize(node, () => calls++, win);
  assert.equal(attached, node);
  assert.equal(calls, 1);
  stop();
  assert.equal(disconnected, true);
});

test("missing or throwing ResizeObserver falls back without breaking header", () => {
  for (const extra of [{}, { ResizeObserver: class { constructor() { throw Error(); } } }]) {
    const win = browser("", extra);
    let calls = 0;
    const stop = watchElementSize({}, () => calls++, win);
    win.emit("resize");
    assert.equal(calls, 2);
    stop();
    assert.equal(win.count("resize"), 0);
  }
});

function storage() {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
}

test("storage distinguishes absent, malformed, and valid data and refuses failed writes", () => {
  const scope = { localStorage: storage(), sessionStorage: storage() };
  assert.deepEqual(readStoredJson("localStorage","test",scope), {ok:true,value:undefined});
  assert.equal(writeStoredText("localStorage","test","{",scope), true);
  assert.deepEqual(readStoredJson("localStorage","test",scope), {ok:false});
  assert.equal(writeStoredJson("localStorage","test",["a"],scope), true);
  assert.deepEqual(readStoredJson("localStorage","test",scope), {ok:true,value:["a"]});
  assert.equal(writeStoredText("localStorage","test",null,scope), true);
  assert.deepEqual(readStoredText("localStorage","test",scope), {ok:true,value:null});
  const failing = { localStorage: {setItem() { throw Error("quota"); }} };
  assert.equal(writeStoredJson("localStorage","test",[],failing), false);
});

test("storage access denied by WebView getters does not throw", () => {
  const scope = {get localStorage() { throw Error("denied"); }, get sessionStorage() { throw Error("denied"); }};
  assert.deepEqual(readStoredJson("localStorage","anything",scope), {ok:false});
  assert.equal(writeStoredText("sessionStorage","id","value",scope),false);
});

test("invalid stored shapes cannot crash archive list or progress initialization", () => {
  assert.deepEqual(storedStrings(null), []);
  assert.deepEqual(storedStrings(["ok",null,4]), ["ok"]);
  assert.deepEqual(storedTimestamps({a:1,b:"bad",c:-1}), {a:1});
  assert.deepEqual(storedProgress({a:{time:1,duration:5},b:null,c:{time:-1,duration:5}}), {a:{time:1,duration:5}});
  assert.deepEqual(storedProgress([]), {});
});

test("local comment IDs support missing randomUUID and random source fallback", () => {
  assert.equal(newLocalId({randomUUID:()=> "uuid"}), "uuid");
  assert.equal(newLocalId({getRandomValues: bytes => bytes.fill(0xab)}), "ab".repeat(16));
  assert.notEqual(newLocalId({}), newLocalId({}));
});

test("partial or unavailable MediaSession preserves supported actions and cleanup", () => {
  const registered = new Map();
  const session = { setActionHandler(action,handler) {
    if (action === "nexttrack") throw Error("unsupported");
    registered.set(action,handler);
  } };
  const win = {navigator: {mediaSession: session}, MediaMetadata: class {constructor() { throw Error("unsupported"); }}};
  let plays = 0;
  const stop = attachMediaSession({title:"Video"},{play:()=>plays++, nexttrack:()=>{}},win);
  registered.get("play")();
  assert.equal(plays,1);
  assert.equal(registered.has("nexttrack"),false);
  stop();
  assert.equal(registered.get("play"),null);
  assert.doesNotThrow(() => attachMediaSession({}, {}, {navigator:{get mediaSession(){throw Error();}}})());
});

test("media session metadata registration and normal release", () => {
  const session = { setActionHandler() {} };
  const stop = attachMediaSession({title:"Video"}, {}, {navigator:{mediaSession:session},MediaMetadata:class {constructor(init){Object.assign(this,init);}}});
  assert.equal(session.metadata.title,"Video");
  stop();
  assert.equal(session.metadata,null);
});

test("duplicate overlay cleanup cannot unlock another active overlay", () => {
  const previous = globalThis.document;
  globalThis.document = {body:{style:{overflow:""}}};
  try {
    const stopOne = lockBodyScroll(), stopTwo = lockBodyScroll();
    stopOne();
    stopOne();
    assert.equal(document.body.style.overflow,"hidden");
    stopTwo();
    assert.equal(document.body.style.overflow,"");
  } finally { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; }
});

test("mobile browser homepage shows app guide without blocking web archive, deep links, PC or Android app", () => {
  assert.equal(shouldShowAppGuide("Mozilla Android Mobile", {}), true);
  assert.equal(shouldShowAppGuide("iPhone Mobile Safari", {}), true);
  assert.equal(shouldShowAppGuide("Mozilla Chrome Windows", {}), false);
  assert.equal(shouldShowAppGuide("Mozilla Android Mobile IKAHIVE-Android/2.0", {}), false);
  assert.equal(shouldShowAppGuide("Mozilla Android Mobile IKAHIVE-NEXT/0.9.24", {}), false);
  assert.equal(shouldShowAppGuide("Mozilla Android Mobile", {view:"archive"}), false);
  assert.equal(shouldShowAppGuide("Mozilla Android Mobile", {v:"abcdefghijk"}), false);
  assert.equal(shouldShowAppGuide("Mozilla Android Mobile", {tab:"shorts"}), false);
});
