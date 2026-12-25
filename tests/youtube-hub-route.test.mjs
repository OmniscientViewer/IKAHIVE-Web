import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

const routeUrl = (version) => new URL(`../app/api/youtube-hub/route.ts?v=${version}`, import.meta.url).href;

async function loadRoute(env) {
  for (const [key, value] of Object.entries(env)) process.env[key] = value;
  const stamp = `${Date.now()}-${Math.random()}`;
  return import(`${routeUrl(stamp)}`);
}

const SECRET = "test-secret";
const TOPIC = "https://www.youtube.com/xml/feeds/videos.xml?channel_id=UC-Fnix71vRP64WXeo0ikd0Q";

function signedBody(secret = SECRET) {
  const body = `<feed><entry><yt:videoId>aaaaaaaaaaa</yt:videoId><yt:channelId>UC-Fnix71vRP64WXeo0ikd0Q</yt:channelId></entry></feed>`;
  const digest = createHmac("sha256", secret).update(body, "utf8").digest("hex");
  return { body, header: `sha256=${digest}` };
}

test("the hub challenge is echoed", async () => {
  const route = await loadRoute({ YOUTUBE_HUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: "token", WEBSUB_VERIFY_TOKEN: "" });
  const url = `https://ikahive.kr/api/youtube-hub?hub.mode=subscribe&hub.topic=${encodeURIComponent(TOPIC)}&hub.challenge=abc123`;
  const response = await route.GET(new Request(url));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "abc123");
});

test("an unexpected topic is rejected", async () => {
  const route = await loadRoute({ YOUTUBE_HUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: "token", WEBSUB_VERIFY_TOKEN: "" });
  const response = await route.GET(new Request("https://ikahive.kr/api/youtube-hub?hub.mode=subscribe&hub.topic=https%3A%2F%2Fevil.example%2Fx&hub.challenge=abc"));
  assert.equal(response.status, 400);
});

test("a verify token is enforced when configured", async () => {
  const route = await loadRoute({ YOUTUBE_HUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: "token", WEBSUB_VERIFY_TOKEN: "shared" });
  const without = await route.GET(new Request(`https://ikahive.kr/api/youtube-hub?hub.mode=subscribe&hub.topic=${encodeURIComponent(TOPIC)}&hub.challenge=abc`));
  assert.equal(without.status, 403);
  const withToken = await route.GET(new Request(`https://ikahive.kr/api/youtube-hub?hub.mode=subscribe&hub.topic=${encodeURIComponent(TOPIC)}&hub.challenge=abc&hub.verify_token=shared`));
  assert.equal(withToken.status, 200);
  assert.equal(await withToken.text(), "abc");
});

test("a signed push dispatches the workflow with the video and channel", async () => {
  const route = await loadRoute({ YOUTUBE_HUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: "token", WEBSUB_VERIFY_TOKEN: "" });
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body) });
    return new Response(null, { status: 204 });
  };
  try {
    const { body, header } = signedBody();
    const response = await route.POST(new Request("https://ikahive.kr/api/youtube-hub", {
      method: "POST",
      headers: { "x-hub-signature-256": header },
      body,
    }));
    assert.equal(response.status, 204);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /dispatches$/);
    assert.equal(calls[0].body.event_type, "youtube-push");
    assert.deepEqual(calls[0].body.client_payload.videos, ["aaaaaaaaaaa"]);
    assert.deepEqual(calls[0].body.client_payload.channels, ["UC-Fnix71vRP64WXeo0ikd0Q"]);
  } finally {
    globalThis.fetch = original;
  }
});

test("an unsigned push is refused", async () => {
  const route = await loadRoute({ YOUTUBE_HUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: "token", WEBSUB_VERIFY_TOKEN: "" });
  const { body } = signedBody();
  const response = await route.POST(new Request("https://ikahive.kr/api/youtube-hub", { method: "POST", body }));
  assert.equal(response.status, 401);
});

test("a wrong secret is refused", async () => {
  const route = await loadRoute({ YOUTUBE_HUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: "token", WEBSUB_VERIFY_TOKEN: "" });
  const { body, header } = signedBody("other-secret");
  const response = await route.POST(new Request("https://ikahive.kr/api/youtube-hub", {
    method: "POST",
    headers: { "x-hub-signature-256": header },
    body,
  }));
  assert.equal(response.status, 401);
});

test("a missing dispatch token is reported, not silently dropped", async () => {
  const route = await loadRoute({ YOUTUBE_HUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: "", WEBSUB_VERIFY_TOKEN: "" });
  const { body, header } = signedBody();
  const response = await route.POST(new Request("https://ikahive.kr/api/youtube-hub", {
    method: "POST",
    headers: { "x-hub-signature-256": header },
    body,
  }));
  assert.equal(response.status, 503);
});
