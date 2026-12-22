import { readFileSync, statSync } from "node:fs";

const home = await fetch("http://localhost:3000/");
const html = await home.text();
const scripts = [...html.matchAll(/src="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((src) => src.includes("/_next/"));
let js = 0;
for (const src of scripts) {
  const url = src.startsWith("http") ? src : `http://localhost:3000${src}`;
  const response = await fetch(url);
  js += Buffer.from(await response.arrayBuffer()).length;
}
console.log(
  JSON.stringify(
    {
      homeHtmlBytes: Buffer.byteLength(html),
      scriptCount: scripts.length,
      scriptBytes: js,
      contentsJson: statSync("contents.json").size,
      catalogJson: statSync("catalog.json").size,
      videosJson: statSync("videos.json").size,
      youtubeLivesJson: statSync("youtube_lives.json").size,
      packageLockRoot: JSON.parse(readFileSync("package-lock.json", "utf8")).packages[""],
    },
    null,
    2,
  ),
);
