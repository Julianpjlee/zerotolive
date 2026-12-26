import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// 用真正的本機 Workers 執行環境與 D1 測試，不模擬。
const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const BASE = "sites.test";
const PORT = 8799;
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
let server;
let data;

// 測試用 Host 標頭假裝成不同網域，所以不用 fetch（它不允許改 Host）。
function send(host, path = "/", { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = request({ host: "127.0.0.1", port: PORT, path, method, headers: { host, ...headers } }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () =>
        resolve({ status: response.statusCode, headers: response.headers, text: Buffer.concat(chunks).toString("utf8") }),
      );
    });
    call.on("error", reject);
    call.end(body);
  });
}

const post = (fields, headers = {}) =>
  send(BASE, "/", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(fields).toString(),
  });

async function create(fields) {
  const response = await post(fields);
  assert.equal(response.status, 303);
  return new URL(response.headers.location).pathname.split("/").pop();
}

before(async () => {
  data = mkdtempSync(join(tmpdir(), "hosting-test-"));
  const migrate = spawnSync(wrangler, ["d1", "migrations", "apply", "zerotolive-hosting", "--local", "--persist-to", data], { cwd: root, env });
  assert.equal(migrate.status, 0, String(migrate.stderr));
  server = spawn(wrangler, ["dev", "--port", String(PORT), "--persist-to", data, "--var", `BASE_DOMAIN:${BASE}`], { cwd: root, env, stdio: "ignore" });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await send(BASE).then((response) => response.status === 200, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("本機伺服器沒有啟動");
});

after(() => {
  server?.kill();
  rmSync(data, { recursive: true, force: true });
});

describe("按生成就拿到網址", () => {
  it("填名稱和簡介後，拿到一個打得開的網址", async () => {
    const slug = await create({ name: "小巷咖啡", about: "手沖咖啡\n每天十點開門" });
    assert.match(slug, /^site-[a-z2-9]{8}$/);

    const done = (await send(BASE, `/done/${slug}`)).text;
    assert.ok(done.includes(`http://${slug}.${BASE}/`));

    const site = await send(`${slug}.${BASE}`);
    assert.equal(site.status, 200);
    const html = site.text;
    assert.ok(html.includes("<h1>小巷咖啡</h1>"));
    assert.ok(html.includes("手沖咖啡\n每天十點開門"));
  });

  it("每次生成的網址都不一樣", async () => {
    const fields = { name: "同名", about: "同內容" };
    assert.notEqual(await create(fields), await create(fields));
  });

  it("客戶填的內容只會變成文字，不會變成程式或標籤", async () => {
    const attack = `<script>alert(1)</script><img src=x onerror=alert(1)>"'&`;
    const slug = await create({ name: `<script>alert(1)</script>"'&`, about: `</p>${attack}` });
    for (const path of [[`${slug}.${BASE}`, "/"], [BASE, `/done/${slug}`]]) {
      const html = (await send(...path)).text;
      assert.doesNotMatch(html, /<script|<img|onerror=alert\(1\)>/);
      assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    }
  });

  it("每一頁都禁止執行腳本", async () => {
    const slug = await create({ name: "安全", about: "標頭" });
    for (const response of [await send(BASE), await send(`${slug}.${BASE}`), await send(BASE, `/done/${slug}`)]) {
      const policy = response.headers["content-security-policy"];
      assert.match(policy, /default-src 'none'/);
      assert.doesNotMatch(policy, /script-src|unsafe/);
      assert.equal(response.headers["x-content-type-options"], "nosniff");
    }
  });

  it("沒填、太長或格式不對時不會建立網站，並用中文說明", async () => {
    for (const fields of [{ name: "", about: "有" }, { name: "有", about: "   " }, { name: "長".repeat(41), about: "有" }, { name: "有", about: "長".repeat(1001) }]) {
      const response = await post(fields);
      assert.equal(response.status, 400);
      assert.match(response.text, /role="alert"/);
    }
    assert.equal((await post({ name: "大", about: "x".repeat(20000) })).status, 400);
    const json = await send(BASE, "/", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(json.status, 400);
  });

  it("不接受別的網站代送表單", async () => {
    assert.equal((await post({ name: "a", about: "b" }, { origin: "http://evil.test" })).status, 403);
    assert.equal((await post({ name: "a", about: "b" }, { origin: "null", "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await post({ name: "a", about: "b" }, { origin: "null", "sec-fetch-site": "same-site" })).status, 403);
    assert.equal((await post({ name: "a", about: "b" }, { origin: `http://${BASE}` })).status, 303);
    assert.equal((await post({ name: "a", about: "b" }, { origin: "null", "sec-fetch-site": "same-origin" })).status, 303);
  });

  it("不存在或奇怪的網址一律找不到", async () => {
    for (const [host, path] of [
      [`site-nothere1.${BASE}`, "/"],
      [`a.b.${BASE}`, "/"],
      [`evil.test`, "/"],
      [BASE, "/done/site-nothere1"],
      [BASE, "/admin"],
    ]) {
      assert.equal((await send(host, path)).status, 404, `${host}${path}`);
    }
    const slug = await create({ name: "a", about: "b" });
    assert.equal((await send(`${slug}.${BASE}`, "/other")).status, 404);
    assert.equal((await send(`${slug}.${BASE}`, "/", { method: "POST" })).status, 405);
  });

  it("看不見的控制字元會被拿掉", async () => {
    const slug = await create({ name: "店\u202e名\u0000", about: "a\u200bb" });
    const html = (await send(`${slug}.${BASE}`)).text;
    assert.doesNotMatch(html, /[\u202e\u200b\u0000]/);
  });
});
