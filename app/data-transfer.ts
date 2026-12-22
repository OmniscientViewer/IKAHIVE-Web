// Explicit, local-only data portability. Never read cookies, sessionStorage or other keys.
const KEYS = ["archive-favorites", "archive-watch-later", "archive-recent", "archive-recent-at", "archive-progress"] as const;
type Key = typeof KEYS[number];
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Progress = { time: number; duration: number };
export type TransferData = {
  "archive-favorites": string[];
  "archive-watch-later": string[];
  "archive-recent": string[];
  "archive-recent-at": Record<string, number>;
  "archive-progress": Record<string, Progress>;
};
type Raw = Record<Key, string | null>;
const MAX_LENGTH = 1_000_000;
const MAX_ITEMS = 10_000;
const RECENT_LIMIT = 50;
const FORMAT = "ikahive-transfer-v1";

function fail(message: string): never { throw new Error(message); }
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function validId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256 &&
    !/[\u0000-\u001f\u007f]/.test(value) && !["__proto__", "constructor", "prototype"].includes(value);
}
function number(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function list(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_ITEMS || !value.every(validId)) fail("목록 형식 또는 크기가 올바르지 않습니다.");
  return [...new Set(value)];
}
function map<T>(value: unknown, predicate: (entry: unknown) => entry is T): Record<string, T> {
  if (!record(value)) fail("기록 형식이 올바르지 않습니다.");
  const entries = Object.entries(value);
  const checked: [string, T][] = [];
  if (entries.length > MAX_ITEMS) fail("기록이 너무 많습니다.");
  for (const [id, entry] of entries) {
    if (!validId(id) || !predicate(entry)) fail("기록 값이 올바르지 않습니다.");
    checked.push([id, entry]);
  }
  return Object.fromEntries(checked);
}
function progress(value: unknown): value is Progress {
  return record(value) && Object.keys(value).length === 2 && number(value.time) && number(value.duration);
}
function validate(value: unknown): TransferData {
  if (!record(value) || Object.keys(value).length !== KEYS.length || !KEYS.every(key => Object.hasOwn(value, key))) {
    fail("지원하지 않는 보관 데이터입니다.");
  }
  return {
    "archive-favorites": list(value["archive-favorites"]),
    "archive-watch-later": list(value["archive-watch-later"]),
    "archive-recent": list(value["archive-recent"]),
    "archive-recent-at": map(value["archive-recent-at"], number),
    "archive-progress": map(value["archive-progress"], progress),
  };
}
function snapshot(storage: StorageLike): Raw {
  return Object.fromEntries(KEYS.map(key => [key, storage.getItem(key)])) as Raw;
}
function parseRaw(raw: Raw): TransferData {
  const value = Object.fromEntries(KEYS.map(key => {
    const text = raw[key];
    if (text !== null && text.length > MAX_LENGTH) fail("기존 보관 데이터가 너무 큽니다. 기존 앱은 그대로 보존하세요.");
    return [key, text === null ? (key === "archive-recent-at" || key === "archive-progress" ? {} : []) : JSON.parse(text)];
  }));
  return validate(value);
}
export function exportTransfer(storage: StorageLike): string {
  const text = JSON.stringify({ format: FORMAT, data: parseRaw(snapshot(storage)) });
  if (text.length > MAX_LENGTH) fail("내보내기 데이터가 너무 큽니다.");
  return text;
}
export function parseTransfer(text: string): TransferData {
  if (typeof text !== "string" || text.length === 0 || text.length > MAX_LENGTH) fail("전송 코드 크기가 올바르지 않습니다.");
  const envelope: unknown = JSON.parse(text);
  if (!record(envelope) || Object.keys(envelope).length !== 2 || envelope.format !== FORMAT) fail("IKAHIVE 전송 코드가 아닙니다.");
  return validate(envelope.data);
}

function mergeList(current: string[], incoming: string[], limit = Number.POSITIVE_INFINITY): string[] {
  // Existing entries always win, including their ordering. Never truncate existing data.
  return [...new Set([...current, ...incoming])].slice(0, Math.max(current.length, limit));
}
export function prepareImport(storage: StorageLike, text: string) {
  const before = snapshot(storage);
  const current = parseRaw(before);
  const incoming = parseTransfer(text);
  const recent = mergeList(current["archive-recent"], incoming["archive-recent"], RECENT_LIMIT);
  const recentSet = new Set(recent);
  const stamps = new Map(Object.entries(current["archive-recent-at"]));
  for (const [id, timestamp] of Object.entries(incoming["archive-recent-at"])) {
    if (recentSet.has(id)) stamps.set(id, Math.max(stamps.get(id) ?? 0, timestamp));
  }
  const merged: TransferData = validate({
    "archive-favorites": mergeList(current["archive-favorites"], incoming["archive-favorites"]),
    "archive-watch-later": mergeList(current["archive-watch-later"], incoming["archive-watch-later"]),
    "archive-recent": recent,
    "archive-recent-at": Object.fromEntries(stamps),
    // Existing playback progress wins conflicts; do not change the destination's playback position.
    "archive-progress": { ...incoming["archive-progress"], ...current["archive-progress"] },
  });
  const changes = KEYS.filter(key => JSON.stringify(current[key]) !== JSON.stringify(merged[key]));
  const counts = {
    favorites: merged["archive-favorites"].length - current["archive-favorites"].length,
    watchLater: merged["archive-watch-later"].length - current["archive-watch-later"].length,
    recent: recent.length - current["archive-recent"].length,
    progress: Object.keys(merged["archive-progress"]).length - Object.keys(current["archive-progress"]).length,
  };
  const skippedRecent = incoming["archive-recent"].filter(id => !recentSet.has(id)).length;
  return { before, merged, changes, counts, skippedRecent };
}
export type ImportPlan = ReturnType<typeof prepareImport>;

// Re-validate the code and require the preview's raw snapshot to still match. No writes before approval.
export function applyImport(storage: StorageLike, text: string, preview: ImportPlan): void {
  const plan = prepareImport(storage, text);
  if (KEYS.some(key => plan.before[key] !== preview.before[key]) ||
      JSON.stringify(plan.merged) !== JSON.stringify(preview.merged)) fail("기록 또는 전송 코드가 변경되었습니다. 다시 검토하세요.");
  const pending = plan.changes.map(key => [key, JSON.stringify(plan.merged[key])] as const);
  if (pending.some(([, json]) => json.length > MAX_LENGTH)) fail("합쳐진 기록이 너무 큽니다.");
  const changed: Key[] = [];
  try {
    for (const [key, json] of pending) {
      storage.setItem(key, json);
      changed.push(key);
    }
  } catch {
    let rollbackFailed = false;
    for (const key of changed.reverse()) {
      try {
        const original = plan.before[key];
        if (original === null) storage.removeItem(key);
        else storage.setItem(key, original);
      } catch { rollbackFailed = true; }
    }
    fail(rollbackFailed
      ? "저장 및 복원이 완전하지 않습니다. 기존 앱과 전송 코드를 보존하세요."
      : "저장에 실패하여 변경을 되돌렸습니다. 기존 앱과 전송 코드를 보존하세요.");
  }
}
