type ActionHandlers = Partial<Record<MediaSessionAction, MediaSessionActionHandler>>;

/** Optional OS media controls must never prevent in-page playback. */
export function attachMediaSession(
  metadata: MediaMetadataInit,
  handlers: ActionHandlers,
  win = typeof window === "undefined" ? undefined : window,
): () => void {
  let session: MediaSession | undefined;
  try {
    session = win?.navigator.mediaSession;
  } catch {
    return () => {};
  }
  if (!session) return () => {};

  let metadataSet = false;
  try {
    if (typeof win?.MediaMetadata === "function") {
      session.metadata = new win.MediaMetadata(metadata);
      metadataSet = true;
    }
  } catch {
    // Playback can continue without OS metadata.
  }
  const registered: MediaSessionAction[] = [];
  for (const [action, handler] of Object.entries(handlers) as [MediaSessionAction, MediaSessionActionHandler][]) {
    try {
      session.setActionHandler(action, handler);
      registered.push(action);
    } catch {
      // WebViews may support only a subset of Media Session actions.
    }
  }
  return () => {
    if (metadataSet) {
      try { session.metadata = null; } catch { /* optional API */ }
    }
    for (const action of registered) {
      try { session.setActionHandler(action, null); } catch { /* optional API */ }
    }
  };
}
