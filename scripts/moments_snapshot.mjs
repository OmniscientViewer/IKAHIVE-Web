import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\//.test(specifier) && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes("/app/")) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { buildSnapshot } = await import("../app/moments/moments-snapshot.ts");
const { buildCatalog } = await import("../app/moments/moments-catalog.ts");

const root = process.cwd();
const dataDir = path.join(root, "data", "moments");
const read = (name) => JSON.parse(readFileSync(path.join(dataDir, name), "utf8"));
const dataset = read("photos.json");
const registry = read("permission-registry.json");
const sources = read("sources.json");

const catalog = buildCatalog(dataset, registry);
const { snapshot, version } = buildSnapshot(dataset, registry, sources);

const target = path.join(root, "public", "moments-snapshot.json");
const versionTarget = path.join(root, "public", "moments-version.json");
writeFileSync(target, `${JSON.stringify(snapshot)}\n`);
writeFileSync(versionTarget, `${JSON.stringify(version, null, 2)}\n`);
hook.deregister();

console.log(
  `moments snapshot v${snapshot.version}: ${snapshot.counts.posts} posts, ${snapshot.counts.photos} photos, ` +
    `members=${snapshot.counts.members}, mode=${snapshot.data_mode}, refused=${catalog.rejected.length}`,
);
console.log(`wrote public/moments-snapshot.json and public/moments-version.json`);
