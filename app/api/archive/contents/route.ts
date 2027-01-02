import { packArchiveContents } from "../../../archive-transport";
import { catalogContents, loadCatalog } from "../../../catalog";

// The Contents/Shorts shelf is ~19k rows (about 6.7 MB packed). Rendering it
// into the HTML made every first paint a 9 MB document, so the browser fetches
// it here instead: one request addressed by the snapshot version and cached
// until that version changes. The page still renders the newest rows itself.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const version = new URL(request.url).searchParams.get("v") ?? "";
  const body = JSON.stringify(packArchiveContents(catalogContents(loadCatalog())));
  const etag = `"${version || "current"}"`;
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ETag: etag,
    "Cache-Control": version ? "public, max-age=31536000, immutable" : "no-store",
  };
  if (version && request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { status: 200, headers });
}
