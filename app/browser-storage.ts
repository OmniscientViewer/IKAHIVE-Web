type StorageKind = "localStorage" | "sessionStorage";
type StorageScope = Pick<Window, StorageKind>;
type ReadResult<T> = { ok: true; value: T } | { ok: false };

function browserScope(): StorageScope | undefined {
  return typeof window === "undefined" ? undefined : window;
}

// The getter itself may throw on WebViews/private browsing, so access
// Storage inside the try block, never as an argument at the call site.
export function readStoredText(kind: StorageKind, key: string, scope = browserScope()): ReadResult<string | null> {
  try {
    if (!scope) return { ok: false };
    return { ok: true, value: scope[kind].getItem(key) };
  } catch {
    return { ok: false };
  }
}

export function writeStoredText(kind: StorageKind, key: string, value: string | null, scope = browserScope()): boolean {
  try {
    if (!scope) return false;
    if (value === null) scope[kind].removeItem(key);
    else scope[kind].setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function readStoredJson(kind: StorageKind, key: string, scope = browserScope()): ReadResult<unknown> {
  const stored = readStoredText(kind, key, scope);
  if (!stored.ok) return stored;
  try {
    return { ok: true, value: stored.value === null ? undefined : JSON.parse(stored.value) };
  } catch {
    return { ok: false };
  }
}

export function writeStoredJson(kind: StorageKind, key: string, value: unknown, scope = browserScope()): boolean {
  try {
    const text = JSON.stringify(value);
    return typeof text === "string" && writeStoredText(kind, key, text, scope);
  } catch {
    return false;
  }
}

export function isStoredRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function storedStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function storedTimestamps(value: unknown): Record<string, number> {
  return isStoredRecord(value)
    ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0))
    : {};
}

export function storedProgress(value: unknown): Record<string, { time: number; duration: number }> {
  if (!isStoredRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, { time: number; duration: number }] => {
    const progress = entry[1];
    return isStoredRecord(progress) &&
      typeof progress.time === "number" && Number.isFinite(progress.time) && progress.time >= 0 &&
      typeof progress.duration === "number" && Number.isFinite(progress.duration) && progress.duration >= 0;
  }));
}

let localIdCounter = 0;

/** A local comment identifier, not an authentication credential. */
export function newLocalId(cryptoProvider: Crypto | undefined = globalThis.crypto): string {
  try {
    if (typeof cryptoProvider?.randomUUID === "function") return cryptoProvider.randomUUID();
    if (typeof cryptoProvider?.getRandomValues === "function") {
      const bytes = cryptoProvider.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    // UUID support is optional on older or non-secure test origins.
  }
  return `local-${Date.now().toString(36)}-${(localIdCounter++).toString(36)}-${Math.random().toString(36).slice(2)}`;
}
