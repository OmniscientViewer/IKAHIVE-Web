import { readFile } from "node:fs/promises";

const lock = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url), "utf8"));
const packages = Object.entries(lock.packages ?? {})
  .filter(([path, value]) => path && value?.version)
  .map(([path, value]) => ({
    name: path.replace(/^node_modules\//, ""),
    version: value.version,
    license: value.license ?? "UNKNOWN",
  }))
  .sort((a, b) => a.license.localeCompare(b.license) || a.name.localeCompare(b.name));

const groups = new Map();
for (const item of packages) {
  const list = groups.get(item.license) ?? [];
  list.push(item);
  groups.set(item.license, list);
}

console.log("# Production dependency license inventory");
console.log("Packages with lockfile license metadata:", packages.length);
for (const [license, items] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`\n## ${license} (${items.length})`);
  for (const item of items) console.log(`- ${item.name}@${item.version}`);
}

const review = packages.filter(({ license }) =>
  /LGPL|GPL|AGPL|MPL|CC-BY|UNKNOWN|SEE LICENSE|UNLICENSED/i.test(license)
);
console.log("\n## Manual review required");
console.log("Count:", review.length);
for (const item of review) console.log(`- ${item.name}@${item.version}: ${item.license}`);

if (packages.some(({ license }) => license === "UNKNOWN" || /UNLICENSED/i.test(license))) {
  console.error("Unknown or unlicensed dependency metadata found.");
  process.exitCode = 1;
}
