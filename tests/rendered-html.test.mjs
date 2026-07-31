import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const projectRoot = new URL("../", import.meta.url);

async function render(pathname) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${pathname}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the pastraQ welcome page", async () => {
  const response = await render("/welcome");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>pastraQ<\/title>/);
  assert.match(html, /pastraQへようこそ/);
  assert.match(html, /<marquee[^>]*>.*入場前にかならずお読みください/s);
  assert.match(html, /ソースまで見るなんて暇なんですね/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/);
});

test("validates destinations on the external-link page", async () => {
  const valid = await render("/out?to=https%3A%2F%2Fexample.com%2Fpath");
  assert.equal(valid.status, 200);
  const validHtml = await valid.text();
  assert.match(validHtml, /example\.com/);
  assert.match(validHtml, /はい、移動します/);

  const invalid = await render("/out?to=javascript%3Aalert%281%29");
  assert.equal(invalid.status, 200);
  assert.match(await invalid.text(), /移動先URLが不正です/);
});

test("keeps the hidden board out of the main client page", async () => {
  const [mainPage, hiddenPage, robots] = await Promise.all([
    readFile(new URL("app/page.tsx", projectRoot), "utf8"),
    readFile(new URL("app/bbs/ura/page.tsx", projectRoot), "utf8"),
    readFile(new URL("public/robots.txt", projectRoot), "utf8"),
  ]);

  assert.doesNotMatch(mainPage, /裏pastraQ|zw3Lyc8KlwI/);
  assert.match(hiddenPage, /裏pastraQ/);
  assert.match(hiddenPage, /TRAQ_TOKEN_KEY/);
  assert.match(hiddenPage, /zw3Lyc8KlwI/);
  assert.match(robots, /Disallow: \/bbs\/ura/);
});
