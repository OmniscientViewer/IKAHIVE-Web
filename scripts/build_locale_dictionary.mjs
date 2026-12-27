// Keep the Android app's remote dictionary exactly in step with the web UI
// messages and reviewed content terms. The file is served from /public.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { terms, livePhrases, titlePhrases } from "../app/content-terms.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readMessages(source) {
  const start = source.indexOf("const messages:");
  const open = source.indexOf("{", start);
  const end = source.indexOf("\n};", open);
  if (start < 0 || open < 0 || end < 0) throw Error("messages table not found");
  const table = source.slice(open, end + 2);
  const messages = Function(`"use strict"; return (${table});`)();
  if (!messages || typeof messages !== "object") throw Error("invalid messages table");
  return messages;
}

export function localeDictionary(project = root) {
  const messages = readMessages(readFileSync(path.join(project, "app", "messages.ts"), "utf8"));
  return {
    schema: 1,
    revision: 1,
    messages,
    terms,
    livePhrases,
    titlePhrases,
  };
}

function hash(payload) {
  return createHash("sha256").update(JSON.stringify({ ...payload, revision: 0 })).digest("hex").slice(0, 16);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = path.join(root, "public", "app-language-v1.json");
  const payload = localeDictionary();
  const digest = hash(payload);
  const previous = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : null;
  const previousDigest = previous ? hash(previous) : "";
  payload.revision = previousDigest === digest ? previous.revision : Number(previous?.revision || 0) + 1 || 1;
  writeFileSync(target, JSON.stringify(payload, null, 2) + "\n");
  console.log(JSON.stringify({
    revision: payload.revision,
    messages: Object.keys(payload.messages).length,
    terms: payload.terms.length,
    livePhrases: payload.livePhrases.length,
    titlePhrases: payload.titlePhrases.length,
    digest,
  }));
}
