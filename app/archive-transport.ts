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
      /** [column, prefix, suffix]: a cell of 1 means prefix + video_id + suffix. */
      templates: [number, string, string][];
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
  // URL-like text columns are mostly "prefix + video_id + suffix". Send the
  // shared shape once and mark matching cells; other values stay verbatim.
  // Runs before the dictionary pass. Text columns never hold real numbers,
  // and template columns are excluded from the dictionary.
  const templates: [number, string, string][] = [];
  const idColumn = fields.indexOf("video_id");
  for (const column of idColumn < 0 ? [] : stringColumns) {
    if (column === idColumn) continue;
    const shapes = new Map<string, number>();
    for (const row of rows) {
      const value = row[column];
      const id = row[idColumn];
      if (typeof value !== "string" || typeof id !== "string" || !id) continue;
      const at = value.indexOf(id);
      if (at < 0) continue;
      const shape = JSON.stringify([value.slice(0, at), value.slice(at + id.length)]);
      shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
    }
    const best = [...shapes].sort((a, b) => b[1] - a[1])[0];
    if (!best || best[1] < rows.length / 2) continue;
    const [prefix, suffix] = JSON.parse(best[0]) as [string, string];
    templates.push([column, prefix, suffix]);
    for (const row of rows) {
      if (row[column] === `${prefix}${row[idColumn]}${suffix}`) row[column] = 1;
    }
  }
  const templated = new Set(templates.map(([column]) => column));

  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const column of stringColumns) {
      if (templated.has(column)) continue;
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
      if (typeof value !== "string" || templated.has(column)) continue;
      const index = indexes.get(value);
      if (index !== undefined) row[column] = index;
    }
  }
  return { kind: "table-v1", fields, stringColumns, dictionary, templates, rows };
}

/** Restore the original records once; the Gallery stays format-agnostic. */
export function unpackArchiveContents(payload: ContentsTransport): ContentVideo[] {
  if (payload.kind === "raw") return payload.contents;
  const { fields, stringColumns, dictionary, templates, rows } = payload;
  const idColumn = fields.indexOf("video_id");
  const shapes = new Map(templates.map(([column, prefix, suffix]) => [column, { prefix, suffix }]));
  // video_id itself may be a dictionary reference.
  const idOf = (row: Cell[]) => {
    const value = row[idColumn];
    return typeof value === "number" ? dictionary[value] : value;
  };
  const textColumns = new Set(stringColumns);
  return rows.map((row) => Object.fromEntries(
    fields.map((field, column) => {
      const value = row[column];
      const shape = shapes.get(column);
      if (shape && value === 1) return [field, `${shape.prefix}${idOf(row)}${shape.suffix}`];
      return [field, textColumns.has(column) && typeof value === "number" ? dictionary[value] : value];
    }),
  ) as ContentVideo);
}
