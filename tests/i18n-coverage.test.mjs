import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { translations } from "../app/messages.ts";

const root = path.resolve(import.meta.dirname, "..");
const files = execFileSync("grep", ["-Rl", "ui(", "app", "--include=*.tsx", "--include=*.ts"], {cwd: root, encoding: "utf8"})
  .trim().split("\n").filter(Boolean);

test("every static interface key passed to ui() is translated in English and Japanese", () => {
  const missing = [];
  for (const file of files) {
    const source = readFileSync(path.join(root, file), "utf8");
    for (const match of source.matchAll(/ui\(\s*["']([^"']+)["']/g)) {
      const key = match[1];
      if (!/[가-힣]/.test(key)) continue;
      if (translations.en(key) === key || translations.ja(key) === key) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("the same key also resolves through the app locale dictionary format", () => {
  const dictionary = JSON.parse(readFileSync(path.join(root, "public/app-language-v1.json"), "utf8"));
  const key = "댓글 {n}개";
  assert.ok(Array.isArray(dictionary.messages[key]));
  assert.equal(dictionary.messages[key].length, 2);
  assert.ok(dictionary.messages[key].every(value => value.length > 0));
});
