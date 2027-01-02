'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { applyFeed, CONTENT_CHECK_MS, validVersion, versionAddress, snapshotAddress, readFeedCache, writeFeedCache, type LiveContent, type FeedVersion } from './live-content';

// Keep Gallery mounted: only its data props change, never its key/player/state.
export function useLiveContent(initial: LiveContent, bundled?: FeedVersion) {
  const [data, setData] = useState(initial);
  const current = useRef(initial);
  // The shelf arrives after first paint, so the merge target has to accept it
  // without discarding a feed update that landed first.
  const replaceContents = useCallback((contents: LiveContent['contents']) => {
    current.current = { ...current.current, contents };
    setData(current.current);
  }, []);
  useEffect(() => {
    let stopped = false, busy = false, timer: ReturnType<typeof setTimeout> | undefined;
    let version = bundled?.version ?? '', publishedAt = bundled ? Date.parse(bundled.generated_at) : 0, failures = 0;
    let controller: AbortController | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (!stopped && !document.hidden) timer = setTimeout(check, Math.min(120_000, CONTENT_CHECK_MS * 2 ** failures));
    };
    async function check() {
      if (stopped || document.hidden || busy) return;
      clearTimeout(timer);
      busy = true;
      controller = new AbortController();
      const signal = controller.signal;
      const timeout = setTimeout(() => controller?.abort(), 12_000);
      try {
        const read = async (url: string) => {
          const res = await fetch(url, { cache: 'no-store', credentials: 'omit', signal });
          if (!res.ok) throw Error(`Feed HTTP ${res.status}`);
          return res.json();
        };
        const probe: unknown = await read(versionAddress());
        if (!validVersion(probe)) throw Error('Invalid version');
        if (probe.version !== version) {
          if (Date.parse(probe.generated_at) < publishedAt) throw Error('Stale feed');
          const body = await read(snapshotAddress(probe.version));
          if (stopped || document.hidden || signal.aborted) return;
          const next = applyFeed(current.current, probe, body);
          current.current = next;
          version = probe.version;
          publishedAt = Date.parse(probe.generated_at);
          setData(next);
          void writeFeedCache({probe, body}).catch(() => {});
        }
        failures = 0;
      } catch {
        if (!document.hidden && !stopped) failures = Math.min(failures + 1, 3);
      } finally {
        clearTimeout(timeout); busy = false; schedule();
      }
    }
    const visibility = () => {
      if (document.hidden) { clearTimeout(timer); controller?.abort(); }
      else if (busy) { controller?.abort(); } else void check();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', check);
    void readFeedCache().then(cached => {
      if (stopped || !cached || !validVersion(cached.probe)) return;
      if (Date.parse(cached.probe.generated_at) > publishedAt) {
        const next = applyFeed(current.current, cached.probe, cached.body);
        current.current = next;
        version = cached.probe.version;
        publishedAt = Date.parse(cached.probe.generated_at);
        setData(next);
      }
    }).catch(() => {}).finally(() => { if (!stopped) void check(); });
    return () => { stopped = true; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('online', check); };
  }, []);
  return { data, replaceContents };
}
