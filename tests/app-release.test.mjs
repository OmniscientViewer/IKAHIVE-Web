import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
const root=path.resolve(import.meta.dirname,"..");
test("only web distribution remains",()=>{
  for(const file of ["app/download/page.tsx","data/app-release.json","public/downloads"]) assert.equal(existsSync(path.join(root,file)),false,file);
  for(const file of ["app/gallery.tsx","app/MobileView.tsx"]) assert.doesNotMatch(readFileSync(path.join(root,file),"utf8"),/href="\/download"/);
});
