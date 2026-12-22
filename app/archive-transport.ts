import type { ContentVideo } from "./archive-types";

type Field = keyof ContentVideo;
type Cell = ContentVideo[Field];

export type ContentsTransport =
  | { kind: "raw"; contents: ContentVideo[] }
  | {
      kind: "table-v1";
      fields: Field[];
      stringColumns: number[];
      dictionary: string[];
      rows: Cell[][];
    };

/**
 * Pack the large Contents/Shorts table for the server-to-client boundary.
 * No fields or records are discarded. Other Gallery props stay unchanged.
 * Only text-only columns may contain numeric dictionary references, so
 * actual numbers (e.g. durations) and arrays (e.g. playlists) are unambiguous.
 */
export function packArchiveContents(contents: ContentVideo[]): ContentsTransport {
  const raw = (): ContentsTransport => ({ kind: "raw", contents });
  if (contents.length < 16) return raw();

  const fields = Object.keys(contents[0]) as Field[];
  const rows: Cell[][] = [];

  // Schema changes, missing fields and undefined values use the original
  // object transport instead of silently changing their semantics.
  for (const video of contents) {
    if (
      Object.keys(video).length !== fields.length ||
      fields.some((field) => !Object.prototype.hasOwnProperty.call(video, field) || video[field] === undefined)
    ) {
      return raw();
    }
    rows.push(fields.map((field) => video[field]));
  }

  const stringColumns = fields
    .map((_, column) => column)
    .filter((column) => rows.every((row) => row[column] === null || typeof row[column] === "string"));
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const column of stringColumns) {
      const value = row[column];
      if (typeof value === "string" && value.length >= 5) {
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }
  }

  const dictionary: string[] = [];
  const indexes = new Map<string, number>();
  for (const [value, count] of counts) {
    if (count < 2) continue;
    // Conservative estimate of JSON representation savings; escaped or
    // non-ASCII content may save still more. Avoid adding unique values.
    const literalLength = value.length + 2;
    const referenceLength = String(dictionary.length).length;
    if (literalLength * count <= literalLength + 1 + referenceLength * count) continue;
    indexes.set(value, dictionary.length);
    dictionary.push(value);
  }
  for (const row of rows) {
    for (const column of stringColumns) {
      const value = row[column];
      if (typeof value !== "string") continue;
      const index = indexes.get(value);
      if (index !== undefined) row[column] = index;
    }
  }
  return { kind: "table-v1", fields, stringColumns, dictionary, rows };
}

/** Restore the original records once; the Gallery stays format-agnostic. */
export function unpackArchiveContents(payload: ContentsTransport): ContentVideo[] {
  if (payload.kind === "raw") return payload.contents;
  const { fields, stringColumns, dictionary, rows } = payload;
  const textColumns = new Set(stringColumns);
  return rows.map((row) => Object.fromEntries(
    fields.map((field, column) => {
      const value = row[column];
      return [field, textColumns.has(column) && typeof value === "number" ? dictionary[value] : value];
    }),
  ) as ContentVideo);
}
