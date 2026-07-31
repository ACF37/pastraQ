import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

const projectRoot = new URL("../", import.meta.url);
const distRoot = new URL("../dist/", import.meta.url);

test("builds pastraQ as a static SPA", async () => {
  const html = await readFile(new URL("index.html", distRoot), "utf8");
  assert.match(html, /<title>pastraQ<\/title>/);
  assert.match(html, /ソースまで見るなんて暇なんですね/);
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(html, /<script[^>]+src="\/assets\/[^"']+\.js"/);
  await assert.rejects(access(new URL("server/index.js", distRoot)));
});

test("bundles every client-side route into the static application", async () => {
  const [router, assetNames] = await Promise.all([
    readFile(new URL("src/main.tsx", projectRoot), "utf8"),
    readdir(new URL("assets/", distRoot)),
  ]);
  const scripts = await Promise.all(
    assetNames.filter((name) => name.endsWith(".js")).map((name) => readFile(new URL(`assets/${name}`, distRoot), "utf8")),
  );
  const bundle = scripts.join("\n");

  assert.match(router, /pathname === "\/out"/);
  assert.match(router, /pathname === "\/bbs\/ura"/);
  assert.match(bundle, /pastraQへようこそ/);
  assert.match(bundle, /入場前にかならずお読みください/);
  assert.match(bundle, /移動先URLが不正です/);
  assert.match(bundle, /2100-01-11/);
  assert.match(bundle, /Pacapaca\{ex-traP_also_means_extra_Pony!!!\}/);
  assert.match(bundle, /ADMIN000/);
});

test("keeps URL validation and the hidden board behavior", async () => {
  const [mainPage, outPage, hiddenPage, robots, envExample] = await Promise.all([
    readFile(new URL("app/page.tsx", projectRoot), "utf8"),
    readFile(new URL("app/out/page.tsx", projectRoot), "utf8"),
    readFile(new URL("app/bbs/ura/page.tsx", projectRoot), "utf8"),
    readFile(new URL("public/robots.txt", projectRoot), "utf8"),
    readFile(new URL(".env.example", projectRoot), "utf8"),
  ]);

  assert.match(mainPage, /import\.meta\.env\.VITE_TRAQ_CLIENT_ID/);
  assert.doesNotMatch(mainPage, /koshiki-traq-client-id|koshiki-traq-api-base/);
  assert.match(envExample, /VITE_TRAQ_CLIENT_ID=/);
  assert.match(outPage, /parsed\.protocol === "http:" \|\| parsed\.protocol === "https:"/);
  assert.doesNotMatch(mainPage, /裏pastraQ|zw3Lyc8KlwI/);
  assert.match(hiddenPage, /裏pastraQ/);
  assert.match(hiddenPage, /TRAQ_TOKEN_KEY/);
  assert.match(hiddenPage, /zw3Lyc8KlwI/);
  assert.match(robots, /Disallow: \/bbs\/ura/);
});
