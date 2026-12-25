import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { auditInstalled } from "../scripts/audit-installed-licenses.mjs";
async function setup(t){
  const root=await mkdtemp(path.join(tmpdir(),"license-evidence-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const lock={packages:{"":{name:"review"},"node_modules/run":{version:"1",license:"MIT"},
    "node_modules/dev":{version:"2",license:"MPL-2.0",dev:true},
    "node_modules/optional":{version:"3",license:"LGPL-3.0-or-later",optional:true}}};
  await writeFile(path.join(root,"package-lock.json"),JSON.stringify(lock));
  for(const [name,version,license] of [["run","1","MIT"],["dev","2","MPL-2.0"]]){
    const dir=path.join(root,"node_modules",name); await mkdir(dir,{recursive:true});
    await writeFile(path.join(dir,"package.json"),JSON.stringify({name,version,license}));
    if(name==="run") await writeFile(path.join(dir,"LICENSE"),"synthetic license");
  }
  const trace=path.join(root,".next","server");
  await mkdir(trace,{recursive:true});
  await writeFile(path.join(trace,"app.nft.json"),JSON.stringify({files:["../../node_modules/run/package.json"]}));
  return{root,lock};
}
test("separates lock entries, installed runtime candidates, dev and server traces",async t=>{
  const {root}=await setup(t);
  const result=await auditInstalled(root);
  assert.equal(result.summary.lockEntries,3);
  assert.equal(result.summary.lockRuntimeCandidates,2);
  assert.equal(result.summary.installedRuntimeCandidates,1);
  assert.equal(result.summary.installedDev,1);
  assert.equal(result.summary.serverTracedPackages,1);
  assert.equal(result.summary.installedManualReview,1);
  const run=result.packages.find(x=>x.name==="run");
  assert.equal(run.tracedServer,true);
  assert.equal(run.notices[0].bytes,17);
  assert.equal(result.publishApproved,false);
  assert.equal(JSON.stringify(result).includes("synthetic license"),false);
});
test("rejects package path traversal and installed identity drift",async t=>{
  const {root,lock}=await setup(t);
  lock.packages["node_modules/../escape"]={version:"1",license:"MIT"};
  await writeFile(path.join(root,"package-lock.json"),JSON.stringify(lock));
  await assert.rejects(auditInstalled(root),/Unsafe lockfile package path/);
  delete lock.packages["node_modules/../escape"];
  await writeFile(path.join(root,"package-lock.json"),JSON.stringify(lock));
  await writeFile(path.join(root,"node_modules/run/package.json"),JSON.stringify({name:"run",version:"99",license:"MIT"}));
  await assert.rejects(auditInstalled(root),/identity differs/);
});
test("rejects symlinked package path rather than reading external package data",async t=>{
  const {root}=await setup(t);
  await rm(path.join(root,"node_modules/run"),{recursive:true});
  await symlink(path.join(root,"node_modules/dev"),path.join(root,"node_modules/run"),"dir");
  await assert.rejects(auditInstalled(root),/Unexpected package symlink/);
});
