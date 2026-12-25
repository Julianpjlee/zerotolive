// 用真正的瀏覽器檢查建置結果：先執行 npm run build，再執行 npm run test:browser。
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { agentPrompt, presetSelection } from "../lib/generate.js";
import { PRESETS } from "../lib/stack-config.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

let server;
let browser;
let base;

// 使用 vercel.json 的安全標頭，才能確認上線後不會被 CSP 擋下。
async function start() {
  const { headers } = JSON.parse(await readFile(join(root, "vercel.json"), "utf8"));
  const shared = Object.fromEntries(headers[0].headers.map(({ key, value }) => [key, value]));
  server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
    const file = path.endsWith("/") ? `${path}index.html` : path;
    const body = await readFile(join(root, "out", file)).catch(() => null);
    response.writeHead(body ? 200 : 404, { ...shared, "Content-Type": TYPES[extname(file)] ?? "text/plain" });
    response.end(body ?? "");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function open({ expand, ...options } = {}) {
  options = { ...options };
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("request", (request) => {
    if (!request.url().startsWith(base)) problems.push(`對外連線：${request.url()}`);
  });
  await page.goto(base);
  // 自己挑功能預設收起來，測試前先展開（關閉 JavaScript 時沒有作用）。
  if (options.javaScriptEnabled !== false && expand !== false) {
    await page.getByRole("button", { name: /自己挑功能/ }).click();
  }
  return { context, page, problems };
}

describe("建置後的網站", () => {
  before(async () => {
    await start();
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
    server?.close();
  });

  it("操作全部功能都沒有違反 CSP、錯誤或對外連線", async () => {
    const { context, page, problems } = await open({ permissions: ["clipboard-read", "clipboard-write"] });
    for (const preset of PRESETS) {
      await page.getByRole("button", { name: preset.name }).click();
      await page.getByRole("button", { name: "複製給 AI" }).click();
      await page.getByRole("button", { name: "已複製" }).waitFor();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(copied, agentPrompt(presetSelection(preset)));
    }
    for (const tab of ["Install", ".env.example", "DEPLOY.md", "AGENTS.md"]) {
      await page.getByRole("tab", { name: tab }).click();
      await page.getByRole("tabpanel", { name: tab }).waitFor();
    }
    await page.getByRole("button", { name: "切換淺色或深色" }).click();
    for (const box of await page.getByRole("checkbox", { disabled: false }).all()) await box.click();
    for (const radio of await page.getByRole("radio").all()) await radio.click();
    assert.deepEqual(problems, []);
    await context.close();
  });

  it("改變選項後不再顯示「已複製」，並說明連帶影響", async () => {
    const { context, page } = await open({ permissions: ["clipboard-read", "clipboard-write"] });
    await page.getByRole("button", { name: "複製給 AI" }).click();
    await page.getByRole("button", { name: "已複製" }).waitFor();
    await page.getByRole("checkbox", { name: /MongoDB Atlas/ }).click();
    await page.getByRole("button", { name: "複製給 AI" }).waitFor({ timeout: 1000 });
    await page.getByText("已一併取消會員登入").waitFor();
    await context.close();
  });

  it("無法複製時顯示失敗並展開全文", async () => {
    const { context, page } = await open();
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"));
    });
    await page.getByRole("button", { name: "複製給 AI" }).click();
    await page.getByRole("button", { name: "無法複製" }).waitFor();
    await page.locator("details[open] pre").waitFor();
    await context.close();
  });

  it("各種畫面大小都沒有橫向捲動，而且分頁與按鈕看得到", async () => {
    for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 500], [1440, 900]]) {
      const { context, page } = await open({ viewport: { width, height } });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, `${width}px 寬度超出 ${overflow}px`);
      if (width < 1024) {
        await page.getByRole("link", { name: "查看結果" }).click();
        await page.getByRole("link", { name: "查看結果" }).waitFor({ state: "hidden" });
      }
      const list = await page.getByRole("tablist").boundingBox();
      const first = await page.getByRole("tab", { name: "AGENTS.md" }).boundingBox();
      assert.ok(first.x >= list.x, `${width}px 的第一個分頁被切掉`);
      const copy = page.getByRole("button", { name: "複製本頁" });
      await copy.scrollIntoViewIfNeeded();
      const box = await copy.boundingBox();
      assert.ok(box.y >= -1 && box.y + box.height <= height + 1, `${width}x${height} 看不到「複製本頁」（${JSON.stringify(box)}）`);
      await context.close();
    }
  });

  it("一開始只突出一鍵部署，自己挑功能收在後面", async () => {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const { context, page } = await open({ viewport: { width, height }, expand: false });
      const deploy = await page.getByRole("link", { name: "一鍵部署" }).first().boundingBox();
      assert.ok(deploy.y + deploy.height <= height, `${width}px 第一個畫面看不到「一鍵部署」`);
      assert.equal(await page.getByRole("button", { name: "複製給 AI" }).count(), 0);
      assert.equal(await page.getByRole("link", { name: "查看結果" }).count(), 0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, `${width}px 寬度超出 ${overflow}px`);
      await context.close();
    }
  });

  it("收起來再展開，勾選的內容還在，收起時不顯示「查看結果」", async () => {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } });
    const toggle = page.getByRole("button", { name: /自己挑功能/ });
    await page.getByRole("button", { name: "收費 SaaS" }).click();
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(await page.getByRole("link", { name: "查看結果" }).count(), 0);
    await toggle.click();
    assert.equal(await page.getByRole("button", { name: "收費 SaaS" }).getAttribute("aria-pressed"), "true");
    await context.close();
  });

  it("關閉 JavaScript 時有說明，AI 說明檔可以讀取", async () => {
    const { context, page } = await open({ javaScriptEnabled: false });
    await page.locator("noscript p").waitFor();
    assert.match(await page.locator("noscript p").innerText(), /需要 JavaScript/);
    for (const path of ["/llms.txt", "/ai/simple.txt", "/ai/files/lib-auth.js.txt"]) {
      assert.equal((await context.request.get(base + path)).status(), 200, path);
    }
    await context.close();
  });
});
