import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
const root=path.resolve(import.meta.dirname,"..");

const walk = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);

test("only web distribution remains",()=>{
  for(const file of ["app/download/page.tsx","data/app-release.json","public/downloads"]) assert.equal(existsSync(path.join(root,file)),false,file);
  for(const file of ["app/gallery.tsx","app/MobileView.tsx"]) assert.doesNotMatch(readFileSync(path.join(root,file),"utf8"),/href="\/download"/);
});

test("no Android build, download path or install script comes back",()=>{
  const workflows = readdirSync(path.join(root,".github/workflows"));
  assert.equal(workflows.some(name => /android|apk/i.test(name)), false, `Android workflow: ${workflows.join(",")}`);
  for(const dir of [".github/workflows","app","src","scripts"]) {
    for(const file of walk(path.join(root,dir))) {
      if(!/\.(ts|tsx|mjs|cjs|js|yml|yaml|css)$/.test(file)) continue;
      assert.doesNotMatch(readFileSync(file,"utf8"),/\.apk\b|\/downloads\/|install-app/i,path.relative(root,file));
    }
  }
});
