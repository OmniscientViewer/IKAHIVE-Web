type BrowserWindow = typeof window;

function browserWindow(): BrowserWindow | undefined {
  return typeof window === "undefined" ? undefined : window;
}

function mediaQuery(win: BrowserWindow | undefined, query: string): MediaQueryList | undefined {
  try {
    return win?.matchMedia?.(query);
  } catch {
    return undefined;
  }
}

export function detectAndroidApp(win = browserWindow()): boolean {
  return /IKAHIVE-Android/i.test(win?.navigator.userAgent || "");
}

export function detectPhoneView(win = browserWindow()): boolean {
  if (!win) return false;
  const ua = win.navigator.userAgent || "";
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  const iPadOs = win.navigator.platform === "MacIntel" && win.navigator.maxTouchPoints > 1;
  const coarsePointer = mediaQuery(win, "(pointer: coarse)")?.matches ?? false;
  const hoverNone = mediaQuery(win, "(hover: none)")?.matches ?? false;
  return detectAndroidApp(win) || mobileUa || iPadOs || (coarsePointer && hoverNone);
}

function subscribeMedia(media: MediaQueryList | undefined, sync: () => void): (() => void) | undefined {
  if (!media) return undefined;
  try {
    if (typeof media.addEventListener === "function" && typeof media.removeEventListener === "function") {
      media.addEventListener("change", sync);
      return () => { try { media.removeEventListener("change", sync); } catch { /* optional API */ } };
    }
  } catch {
    // Some older WebViews expose only the legacy listener implementation.
  }
  try {
    if (typeof media.addListener === "function" && typeof media.removeListener === "function") {
      media.addListener(sync);
      return () => { try { media.removeListener(sync); } catch { /* optional API */ } };
    }
  } catch {
    // Window resize/orientation events are the fallback.
  }
  return undefined;
}

export function watchPlatform(
  onChange: (mobile: boolean, android: boolean) => void,
  win = browserWindow(),
): () => void {
  if (!win) return () => {};
  const sync = () => onChange(detectPhoneView(win), detectAndroidApp(win));
  sync();
  const cleanup = [
    subscribeMedia(mediaQuery(win, "(pointer: coarse)"), sync),
    subscribeMedia(mediaQuery(win, "(hover: none)"), sync),
  ];
  win.addEventListener("orientationchange", sync);
  if (cleanup.some((unsubscribe) => !unsubscribe)) win.addEventListener("resize", sync);
  return () => {
    for (const unsubscribe of cleanup) unsubscribe?.();
    win.removeEventListener("orientationchange", sync);
    win.removeEventListener("resize", sync);
  };
}

export function watchLandscape(onChange: (landscape: boolean) => void, win = browserWindow()): () => void {
  if (!win) return () => {};
  const media = mediaQuery(win, "(orientation: landscape)");
  const sync = () => onChange(media?.matches ?? (win.innerWidth > win.innerHeight));
  sync();
  const unsubscribe = subscribeMedia(media, sync);
  if (!unsubscribe) {
    win.addEventListener("resize", sync);
    win.addEventListener("orientationchange", sync);
  }
  return () => {
    unsubscribe?.();
    win.removeEventListener("resize", sync);
    win.removeEventListener("orientationchange", sync);
  };
}

export function watchElementSize(node: Element, sync: () => void, win = browserWindow()): () => void {
  sync();
  if (!win) return () => {};
  let observer: ResizeObserver | undefined;
  try {
    if (typeof win.ResizeObserver === "function") {
      observer = new win.ResizeObserver(sync);
      observer.observe(node);
      return () => { try { observer?.disconnect(); } catch { /* optional API */ } };
    }
  } catch {
    try { observer?.disconnect(); } catch { /* optional API */ }
  }
  win.addEventListener("resize", sync);
  win.addEventListener("orientationchange", sync);
  return () => {
    win.removeEventListener("resize", sync);
    win.removeEventListener("orientationchange", sync);
  };
}
