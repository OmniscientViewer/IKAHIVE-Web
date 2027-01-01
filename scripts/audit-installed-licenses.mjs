// Installed inventory is not a distribution bill of materials or a license grant.
import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const hash = data => createHash("sha256").update(data).digest("hex");
const licenseName = name => /^(licenses?|licences?|copying|notice|copyright)(?:$|[._ -])/i.test(name);
const inside = (base, target) => {
  const rel = path.relative(base, target);
  return rel === "" || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep));
};
async function jsonFile(p) { return JSON.parse(await readFile(p, "utf8")); }
async function stat(p) {
  try { return await lstat(p); }
  catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") return null; throw e; }
}
function normalizeLicense(license) {
  if (typeof license === "string" && license.trim()) return license.trim();
  if (typeof license?.type === "string" && license.type.trim()) return license.type.trim();
  return null;
}
function group(records, key) {
  const counts = {};
  for (const row of records) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort());
}
async function collectNotices(dir, root, recursive = false, base = dir) {
  const list = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory() && (recursive || licenseName(entry.name))) {
      list.push(...await collectNotices(p, root, true, base));
    } else if (entry.isFile() && (licenseName(entry.name) || (recursive && licenseName(path.basename(dir))))) {
      if (!inside(root, await realpath(p))) throw Error("Notice escapes review directory");
      const bytes = await readFile(p);
      list.push({ path: path.relative(base, p).split(path.sep).join("/"), bytes: bytes.length, sha256: hash(bytes) });
    }
  }
  return list.sort((a,b) => a.path.localeCompare(b.path));
}
async function traceFiles(dir) {
  const output = [];
  if (!(await stat(dir))?.isDirectory()) return output;
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir,item.name);
    if (item.isDirectory()) output.push(...await traceFiles(p));
    else if (item.isFile() && item.name.endsWith(".nft.json")) output.push(p);
  }
  return output.sort();
}

export async function auditInstalled(rootDir) {
  const root = await realpath(rootDir);
  const lock = await jsonFile(path.join(root,"package-lock.json"));
  if (!(await stat(path.join(root,"node_modules")))?.isDirectory()) throw Error("Run npm ci in the review directory first");
  if (!lock.packages || typeof lock.packages !== "object") throw Error("Expected npm lockfile packages");
  const entries = Object.entries(lock.packages).filter(([key, value]) => key && value?.version);
  if (!entries.length) throw Error("Empty dependency inventory");
  const rows = [];
  for (const [key, entry] of entries) {
    // Lockfile keys are paths relative to the export root, never arbitrary files.
    if (!key.startsWith("node_modules/") || key.includes("\\") || key.split("/").some(s => !s || s === "." || s === ".."))
      throw Error("Unsafe lockfile package path: " + key);
    const dir = path.resolve(root,key);
    if (!inside(root,dir)) throw Error("Lockfile package escaped review directory");
    const row = { path:key, name:entry.name ?? key.split("node_modules/").at(-1),
      version:entry.version, lockLicense:normalizeLicense(entry.license), dev:entry.dev === true,
      optional:entry.optional === true, devOptional:entry.devOptional === true,
      installed:false, packageLicense:null, notices:[], tracedServer:false, review:[] };
    const info = await stat(dir);
    if (!info) {
      if (!row.optional && !row.devOptional && !row.dev) row.review.push("runtime-candidate-not-installed");
      rows.push(row); continue;
    }
    if (!info.isDirectory() || await realpath(dir) !== dir) throw Error("Unexpected package symlink/path: " + key);
    const manifestPath = path.join(dir,"package.json");
    if (!(await stat(manifestPath))?.isFile()) throw Error("Installed lock entry lacks a regular package.json: " + key);
    const pkg = await jsonFile(manifestPath);
    if (pkg.name !== row.name || pkg.version !== row.version) throw Error("Installed package identity differs from lockfile: " + key);
    row.installed=true;
    row.packageLicense=normalizeLicense(pkg.license);
    row.notices=await collectNotices(dir,root);
    if (!row.packageLicense || !row.lockLicense || row.packageLicense !== row.lockLicense) row.review.push("license-metadata-missing-or-different");
    if (!row.notices.length) row.review.push("no-root-license-or-notice-file-found");
    if (/LGPL|GPL|AGPL|MPL|CC-BY|BlueOak|UNKNOWN|UNLICENSED|SEE LICENSE/i.test(row.packageLicense ?? "UNKNOWN")) row.review.push("manual-license-family-review");
    rows.push(row);
  }
  // Next's server output traces are evidence of references, not a complete client/server/native SBOM.
  const traces = await traceFiles(path.join(root,".next","server"));
  const ordered = rows.filter(r=>r.installed).sort((a,b)=>b.path.length-a.path.length);
  const unmatched = new Set();
  let externalOrUnresolvedTracePaths = 0;
  for (const trace of traces) {
    const parsed = await jsonFile(trace);
    if (!Array.isArray(parsed.files)) throw Error("Invalid Next file trace");
    for (const file of parsed.files) {
      if (typeof file !== "string") throw Error("Invalid trace path");
      const candidate=path.resolve(path.dirname(trace),file);
      if (!inside(root,candidate)) { externalOrUnresolvedTracePaths++; continue; }
      const key=path.relative(root,candidate).split(path.sep).join("/");
      if (!key.startsWith("node_modules/")) continue;
      const row=ordered.find(r=>key===r.path || key.startsWith(r.path+"/"));
      if(row) row.tracedServer=true;
      else unmatched.add(key);
    }
  }
  // Vendored Next code is not separately represented by the top-level npm lock.
  // Record its notice-file fingerprints, but do not claim these are all bundled modules.
  const compiled=path.join(root,"node_modules","next","dist","compiled");
  const nextCompiledNotices=(await stat(compiled))?.isDirectory() ? await collectNotices(compiled,root,true) : [];
  const installed=rows.filter(r=>r.installed), candidates=rows.filter(r=>!r.dev);
  const runtime=candidates.filter(r=>r.installed);
  return {
    purpose:"local-installed-license-evidence-only", publishApproved:false, platform:process.platform, arch:process.arch,
    lockfileSha256:hash(await readFile(path.join(root,"package-lock.json"))),
    summary:{lockEntries:rows.length, lockRuntimeCandidates:candidates.length,
      installed:installed.length, installedRuntimeCandidates:runtime.length, installedDev:installed.length-runtime.length,
      installedRuntimeLicenses:group(runtime,r=>r.packageLicense??"UNKNOWN"),
      installedManualReview:installed.filter(r=>r.review.length).length,
      nextCompiledNoticeFiles:nextCompiledNotices.length, serverTraceFiles:traces.length,
      serverTracedPackages:installed.filter(r=>r.tracedServer).length,
      externalOrUnresolvedTracePaths, unmatchedNodeModulesTracePaths:unmatched.size},
    packages:rows.sort((a,b)=>a.path.localeCompare(b.path)),
    nextCompiledNotices,
    limitations:["One platform and npm installation only; dev=false is a runtime candidate, not proof of shipment.",
      "Server traces omit client bundles and may omit dynamically loaded or native assets.",
      "Notice fingerprints are not complete attribution or permission, and nested/vendored components may require separate review."],
  };
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length!==3) throw Error("Usage: node scripts/audit-installed-licenses.mjs <built-review-folder>");
  console.log(JSON.stringify(await auditInstalled(process.argv[2]),null,2));
}
