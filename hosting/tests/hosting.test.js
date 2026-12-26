import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { normalize, TEMPLATES } from "../src/content.js";
import { generate, RULES, samples } from "../src/generate.js";
import { readForm, sameOrigin } from "../src/http.js";
import { ICONS } from "../src/icons.js";
import { BODY_MAX, CONTACT_MAX, EXTRA_MAX, GALLERY_MAX, PROMPT_MAX } from "../src/limits.js";
import { donePage, NOTES, noteFor, noteQuery, readNote, siteIcon, sitePage } from "../src/pages.js";
import { AXES, AXIS_IDS, compose, defaultLook, describe as describeLook, LEGACY, lookKey, valid } from "../src/look.js";
import { PALETTE_IDS, THEME } from "../src/palettes.js";
import { siteCssFor, siteCssPath } from "../src/site-css.js";
import { siteBody } from "../src/site-html.js";
import { STOCK } from "../src/stock.js";

// 用真正的本機 Workers 執行環境與 D1 測試，不模擬。
const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const BASE = "sites.test";
const HOME = `http://${BASE}`;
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
        resolve({ status: response.statusCode, headers: response.headers, bytes: Buffer.concat(chunks), text: Buffer.concat(chunks).toString("utf8") }),
      );
    });
    call.on("error", reject);
    call.end(body);
  });
}

const FORM = "application/x-www-form-urlencoded";
// 瀏覽器從後台自己的表單送出時會帶的標頭。沒有這些，POST 一律 403。
const SAME = { origin: HOME, "sec-fetch-site": "same-origin" };

// from：代表「從哪裡送出」的標頭，預設是後台自己；要測別的來源時整組換掉。
const post = (fields, from = SAME) =>
  send(BASE, "/", { method: "POST", headers: { "content-type": FORM, ...from }, body: new URLSearchParams(fields).toString() });

// 生成一個網站，回傳名稱、轉址位置、Cookie，以及完成頁與網站的 HTML。
// done 是建立者（帶著認領 Cookie）看到的完成頁；guest 是別人拿到同一個網址看到的。
async function create(fields) {
  const response = await post(fields);
  assert.equal(response.status, 303, response.text);
  const location = response.headers.location;
  const slug = new URL(location, HOME).pathname.split("/").pop();
  const cookies = response.headers["set-cookie"] ?? [];
  const cookie = cookies.map((value) => value.split(";")[0]).join("; ");
  const done = await send(BASE, location, { headers: { cookie } });
  const guest = await send(BASE, location);
  const site = await send(`${slug}.${BASE}`);
  assert.equal(done.status, 200);
  assert.equal(guest.status, 200);
  assert.equal(site.status, 200);
  // 每一個生成出來的網站都順便檢查：沒有腳本，圖片只來自固定的三種網址。
  cleanSite(site.text);
  return { slug, location, cookies, cookie, response, done: done.text, guest: guest.text, site: site.text };
}

const count = (text, part) => text.split(part).length - 1;
// 頁面裡真正的標籤（客戶的字裡的 < > 都已經轉成文字，所以不會被算進來）。
const tags = (html) => html.match(/<[a-zA-Z][^>]*>/g) ?? [];
// 標籤上的屬性，一個一個讀（值裡面的字不會被當成另一個屬性）。屬性的值一律用雙引號包著，cleanSite() 會確認。
const attributes = (tag) => [...tag.matchAll(/\s([a-zA-Z][a-zA-Z0-9:-]*)(?:="([^"]*)")?/g)].map((match) => [match[1].toLowerCase(), match[2] ?? ""]);
// 所有標籤上的 src。
const srcs = (html) => tags(html).flatMap((tag) => attributes(tag).filter(([name]) => name === "src").map(([, value]) => value));
// 客戶網站上的 src 只有三種：內建示意照片、這個網站自己上傳的照片、小圖示。
const SRC = /^\/_z\/(stock\/[a-z0-9-]+\.jpg|photo\/[0-9a-f]{32}|icon\.svg)$/;
// <img> 的每個屬性都是我們自己寫的，只有 alt 是文字。
const IMG = /^<img src="\/_z\/(?:stock\/[a-z0-9-]+\.jpg|photo\/[0-9a-f]{32})" alt="[^"<>]*" width="[1-9]\d{1,4}" height="[1-9]\d{1,4}"(?: fetchpriority="high"| loading="lazy") decoding="async">$/;
const STOCK_TAG = '<span class="stock-tag">示意圖</span>';
// 客戶的網站：沒有任何腳本；有 src 的只有 <img>，而且網址只有上面三種。
function cleanSite(html) {
  assert.doesNotMatch(html, /<script|<\/script|<style|<iframe|<object|<embed|<base|<source|<picture|<video|<audio/i);
  // 屬性的值是文字（客戶寫的字會在裡面），先拿掉再看有沒有不該出現的屬性；網址開頭是 javascript: 的屬性一個都不能有。
  const bare = tags(html).map((tag) => tag.replace(/"[^"]*"/g, '""')).join("\n");
  assert.doesNotMatch(bare, /\sstyle=|\son[a-z]+=|srcset|'|=(?!"")/i);
  for (const tag of tags(html)) {
    for (const [name, value] of attributes(tag)) assert.doesNotMatch(value, /^\s*(?:javascript|data|vbscript|blob):/i, `${name}=${value}`);
    if (/^<img[\s>]/i.test(tag)) assert.match(tag, IMG);
    else assert.ok(!attributes(tag).some(([name]) => name === "src"), tag);
  }
  for (const src of srcs(html)) assert.match(src, SRC);
  // 每一張示意照片都帶「示意圖」標籤，客戶上傳的沒有。
  assert.equal(count(html, STOCK_TAG), count(html, 'src="/_z/stock/'));
  assert.equal(count(html, "示意圖"), count(html, STOCK_TAG));
  assert.equal(count(html, '<figure class="photo'), count(html, "<img "));
}
// 完成頁唯一的一支腳本：只有建立者看到的那一頁有。
const UPLOAD_SCRIPT = '<script src="/_z/upload.js" defer></script>';
// 建立者的完成頁：剛好一支腳本。拿掉它之後回傳剩下的 HTML，讓原本「不可以有腳本」的檢查照樣做。
function ownerDone(html) {
  assert.equal(count(html, UPLOAD_SCRIPT), 1);
  const rest = html.replace(UPLOAD_SCRIPT, "");
  assert.doesNotMatch(rest, /<script|<\/script/i);
  return rest;
}
// 一個區塊的 HTML（<section class="名稱 ...">…</section>）。
const part = (html, name) => new RegExp(`<section class="(?:sec )?${name}[" ][\\s\\S]*?</section>`).exec(html)?.[0] ?? "";
const esc = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const section = (html, id) => html.includes(`aria-labelledby="${id}"`);
// 完成頁「網站上還沒有這些」清單裡的項目。
const missing = (html) => [...html.matchAll(/<li>([^<]*)<\/li>/g)].map((match) => match[1]);
const hrefs = (html) => [...html.matchAll(/\shref="([^"]*)"/g)].map((match) => match[1]);
// 資訊區塊的一列。
const row = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
// 每個客戶網站都有的連結：頁內錨點、樣式、小圖示、字體、回後台首頁。除此之外只會多出聯絡方式的連結。
const FIXED = /^(#[a-z]+|\/_z\/site-[a-z.]+\.[a-z0-9]+\.css|\/_z\/icon\.svg|https:\/\/fonts\.gstatic\.com|https:\/\/fonts\.googleapis\.com\/css2\?[^"]*|http:\/\/sites\.test)$/;

// 這段話會拿到哪一種風格與配色：generate() 用同一個函式選，測試不把結果寫死。
const chosen = async (prompt) => {
  const { content } = await generate({}, { prompt });
  return { look: content.look, palette: content.palette };
};
const shell = async (template, prompt) => {
  const { look, palette } = await chosen(prompt);
  return `<div class="site t-${template} p-${palette} ty-${look.type} ph-${look.photo} d-${look.detail}">`;
};
// 這些區塊都在頁面上，而且照這個風格自己的順序排。
function inOrder(html, look, ids) {
  const order = AXES.order[look.order].list.filter((id) => ids.includes(id)).map((id) => html.indexOf(`aria-labelledby="${id}"`));
  assert.equal(order.length, ids.length);
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
}
// 主標題：每一行一個 <span>，class 只是字級。
const h1 = (lines) => new RegExp(`<h1 class="[a-z0-9 -]+">${lines.map((line) => `<span>${line}</span>`).join("")}</h1>`);

const PROMPTS = {
  food: "小巷咖啡，在台南巷子裡賣手沖咖啡和自己烤的司康、肉桂捲，週一公休。",
  service: "晨光居家清潔，大台北定期打掃和冷氣清洗",
  portfolio: "我是林予安，接案插畫師",
  none: "阿明的店，賣很多東西",
};
const REMINDER = "聯絡方式（電話、LINE 或 IG）";
// 完成頁緊接在標題下面的說明：內容是模擬的時候才有。
const TRIAL = "試用版：AI 還沒接上。現在網站上的店名和文案是事先寫好的範例，不是照你寫的話產生的。";
const TOO_BIG = "送出的內容太長或格式不對";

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

describe("說一兩句話就拿到網站", () => {
  it("首頁是一張表單：一兩句話（必填），聯絡方式、地址、時間（選填）", async () => {
    const response = await send(BASE);
    assert.equal(response.status, 200);
    assert.match(response.text, /<form method="post" action="\/">/);
    assert.match(response.text, new RegExp(`<textarea id="prompt" name="prompt" required maxlength="${PROMPT_MAX}"`));
    assert.match(response.text, new RegExp(`<input id="contact" name="contact" maxlength="${CONTACT_MAX}" value=""`));
    assert.match(response.text, new RegExp(`<input id="address" name="address" maxlength="${EXTRA_MAX}" value=""`));
    assert.match(response.text, new RegExp(`<input id="hours" name="hours" maxlength="${EXTRA_MAX}" value=""`));
    assert.doesNotMatch(response.text, /<input[^>]*required/);
    // 地址與時間收在「想多填一點」裡，沒填的時候是收合的。
    assert.match(response.text, /<details>\n<summary>/);
    assert.equal(count(response.text, "<input "), 3);
    assert.doesNotMatch(response.text, /role="alert"/);
  });

  it("生成後轉到完成頁，完成頁有網址，網址打得開", async () => {
    const { slug, location, response, done } = await create({ prompt: PROMPTS.food });
    assert.match(slug, /^site-[a-z2-9]{8}$/);
    assert.equal(location, `/done/${slug}?demo=1`);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.ok(done.includes(`href="http://${slug}.${BASE}/"`));
    assert.ok(done.includes("「小巷咖啡」"));
    // 模擬的內容要老實說不是 AI 寫的；沒有 demo 記號時不顯示。
    assert.ok(done.includes(`<h1>網站上線了</h1>\n<p class="note small">${TRIAL}</p>`));
    assert.ok(!(await send(BASE, `/done/${slug}`)).text.includes("試用版"));
  });

  it("每次生成的網址都不一樣", async () => {
    const fields = { prompt: PROMPTS.none };
    assert.notEqual((await create(fields)).slug, (await create(fields)).slug);
  });

  it("餐飲版型", async () => {
    const { done, site } = await create({ prompt: PROMPTS.food });
    assert.ok(done.includes("餐飲版型"));
    const { look, palette } = await chosen(PROMPTS.food);
    assert.ok(done.includes(`樣子是「${describeLook(look, palette)}」`));
    assert.ok(site.includes(await shell("food", PROMPTS.food)));
    assert.ok(site.includes("<title>小巷咖啡｜台南巷子裡的手沖咖啡與自家烘焙</title>"));
    assert.match(site, h1(["轉進巷子，", "慢慢喝一杯。"]));
    // 第一個畫面與故事旁邊各有一張內建的示意照片，都帶「示意圖」標籤。
    assert.deepEqual(srcs(part(site, "hero")), ["/_z/stock/food-1.jpg"]);
    assert.deepEqual(srcs(part(site, "story")), ["/_z/stock/food-2.jpg"]);
    assert.equal(count(site, STOCK_TAG), 2);
    assert.equal(count(site, "<img "), 2);
    // 品項與相簿不放示意照片。
    assert.deepEqual(srcs(part(site, "items")), []);
    assert.ok(!section(site, "gallery"));
    // 特色三項、品項三項，每一項的名稱與說明都在自己的區塊裡；編號不放（它不代表任何事）。
    assert.equal(count(part(site, "features"), "<h3"), 3);
    assert.equal(count(part(site, "items"), "<h3"), 3);
    assert.equal(count(part(site, "items"), '<p class="text">'), 3);
    assert.ok(!site.includes('class="number"'));
    // 小圖示只有用得到的排法才畫。
    assert.equal(count(site, '<svg class="icon"'), look.items === "sheet" ? 3 : 0);
    assert.ok(site.includes('<ul class="tags"><li>週末限定</li></ul>'));
    assert.ok(part(site, "story").includes('<p class="quote">'));
    // 四個區塊都在，順序跟著風格。
    inOrder(site, look, ["features", "items", "story", "contact"]);
    assert.ok(site.includes(`<dl class="info">${row("所在地", "台南")}${row("公休日", "每週一")}</dl>`));
  });

  it("服務業版型", async () => {
    const { done, site } = await create({ prompt: PROMPTS.service });
    assert.ok(done.includes("服務業版型"));
    const { look } = await chosen(PROMPTS.service);
    assert.ok(site.includes(await shell("service", PROMPTS.service)));
    assert.ok(site.includes("晨光居家清潔"));
    assert.deepEqual(srcs(part(site, "hero")), ["/_z/stock/service-1.jpg"]);
    assert.deepEqual(srcs(part(site, "story")), ["/_z/stock/service-2.jpg"]);
    assert.equal(count(site, STOCK_TAG), 2);
    assert.deepEqual(srcs(part(site, "items")), []);
    assert.equal(count(part(site, "items"), "<h3"), 3);
    assert.equal(count(part(site, "items"), '<p class="text">'), 3);
    assert.equal(count(part(site, "features"), "<h3"), 3);
    assert.ok(!site.includes('class="number"'));
    inOrder(site, look, ["items", "features", "story", "contact"]);
    assert.ok(site.includes(`<dl class="info">${row("服務範圍", "大台北地區")}${row("服務時間", "週一到週六")}</dl>`));
    // 只載入這個樣子選到的那一組字體與它自己的樣式。
    assert.equal(count(site, "fonts.googleapis.com"), 1);
    assert.ok(site.includes(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${AXES.type[look.type].fonts}&display=swap">`));
    assert.match(site, /<link rel="stylesheet" href="\/_z\/site-service\.[a-z.]+\.[a-z0-9]+\.css">/);
  });

  it("個人作品版型", async () => {
    const { done, site } = await create({ prompt: PROMPTS.portfolio });
    assert.ok(done.includes("個人作品版型"));
    const { look } = await chosen(PROMPTS.portfolio);
    assert.ok(site.includes(await shell("portfolio", PROMPTS.portfolio)));
    assert.ok(site.includes("林予安"));
    // 個人作品不放示意照片：訪客會以為那是本人的作品。
    assert.doesNotMatch(site, /<img|<figure|示意圖|\/_z\/stock\//);
    assert.equal(count(part(site, "items"), "<h3"), 3);
    assert.equal(count(part(site, "features"), "<h3"), 2);
    assert.ok(!site.includes('class="quote"'));
    // 接案項目、關於我、合作方式都在；沒有客戶給的資料，所以沒有聯絡區塊，也沒有作品區塊。
    inOrder(site, look, ["items", "story", "features"]);
    for (const id of ["contact", "gallery"]) assert.ok(!section(site, id), id);
    assert.ok(site.includes("/_z/site-portfolio."));
  });

  it("小標和標題講同一件事時不顯示小標", async () => {
    const { site } = await create({ prompt: PROMPTS.portfolio });
    // 「接案項目」這個小標配上「可以找我畫這些」會顯示；餐飲的「品項」配「店裡賣什麼」也會。
    assert.ok(site.includes('<p class="eyebrow">接案項目</p>'));
    const body = (await sitePage(normalize({ name: "店", hero: { headline: ["標題"] }, items: { eyebrow: "品項", title: "我們的品項", list: [{ name: "茶" }] } }), HOME).text());
    assert.ok(body.includes('<h2 id="items">我們的品項</h2>'));
    assert.ok(!body.includes('class="eyebrow"'));
  });

  it("對不到範例時只用客戶自己寫的字", async () => {
    const { done, site } = await create({ prompt: PROMPTS.none });
    assert.ok(done.includes("「阿明的店」"));
    assert.ok(done.includes("服務業版型"));
    assert.ok(site.includes(await shell("service", PROMPTS.none)));
    assert.ok(site.includes("<title>阿明的店</title>"));
    assert.match(site, h1(["阿明的店"]));
    assert.ok(site.includes(`<p class="lead">${PROMPTS.none}</p>`));
    for (const id of ["features", "items", "story", "contact"]) assert.ok(!section(site, id), id);
    // 對不到範例時用服務業版型，主視覺一樣是示意照片；沒有故事區塊，所以只有一張。
    assert.deepEqual(srcs(site).filter((src) => src !== "/_z/icon.svg"), ["/_z/stock/service-1.jpg"]);
    assert.equal(count(site, STOCK_TAG), 1);
    assert.ok(!site.includes('class="buttons"'));
    assert.deepEqual(missing(done), [REMINDER, "服務或產品", "關於你的介紹"]);
  });

  it("看不見的字元會被拿掉", async () => {
    // 方向控制、零寬字元、軟連字號、韓文填充字元、標籤字元、疊了一堆的組合符號。
    const prompt = "阿\u00ad明\u3164的\u115f店\u{e0041}\u{e007f}\u061c 賣\u202e東\u0000西" + "\u0e49".repeat(30);
    const { done, site } = await create({ prompt, contact: "LINE：\u202eabc\u0000", address: "台\u00ad南\u3164市\u200b", hours: "\ufeff週\u061c一\u{e0020}公休" });
    for (const html of [done, site]) {
      assert.doesNotMatch(html, /[\p{Cf}\u0000\u115f\u1160\u3164\uffa0\u{e0000}-\u{e0fff}]/u);
      assert.doesNotMatch(html, /\p{M}{3}/u);
    }
    assert.ok(site.includes("<title>阿明的店</title>"));
    // 表單這一層先把控制字元與方向控制換成空白，其餘的由 normalize() 拿掉；疊在一起的組合符號最多留兩個。
    assert.ok(site.includes('<p class="lead">阿明的店 賣 東 西\u0e49\u0e49</p>'));
    assert.ok(site.includes(row("LINE", '<a href="https://line.me/ti/p/~abc" rel="noopener noreferrer">abc</a>')));
    assert.ok(site.includes(row("服務地區", "台南市")));
    assert.ok(site.includes(row("服務時間", "週一公休")));
  });
});

describe("聯絡方式", () => {
  it("有填：放進聯絡區塊，完成頁不再提醒", async () => {
    const { done, site } = await create({ prompt: PROMPTS.portfolio, contact: "IG：@alleycoffee" });
    assert.ok(section(site, "contact"));
    assert.ok(site.includes('href="#contact"'));
    assert.ok(site.includes(`<dl class="info">${row("IG", '<a href="https://www.instagram.com/alleycoffee/" rel="noopener noreferrer">@alleycoffee</a>')}</dl>`));
    assert.ok(!site.includes("tel:"));
    assert.deepEqual(missing(done), ["作品連結", "合作過的案子"]);
  });

  it("沒填：網站上不放聯絡區塊，完成頁提醒補上", async () => {
    const { done, site } = await create({ prompt: PROMPTS.portfolio });
    assert.ok(!section(site, "contact"));
    assert.ok(!site.includes('href="#contact"'));
    assert.ok(!site.includes("聯絡方式"));
    assert.ok(!site.includes('<dl class="info">'));
    assert.deepEqual(missing(done), [REMINDER, "作品連結", "合作過的案子"]);
    // 提醒只給建立的人看，不會出現在公開網站上。
    assert.ok(!site.includes("作品連結"));
  });

  it("範例本身有客戶提過的事實時，沒填聯絡方式也有資訊區塊，但不會冒出聯絡方式或按鈕", async () => {
    const { done, site } = await create({ prompt: PROMPTS.food });
    assert.ok(section(site, "contact"));
    assert.ok(!site.includes("聯絡方式"));
    assert.ok(!site.includes("tel:"));
    const box = part(site, "contact");
    assert.ok(box.length > 100);
    assert.doesNotMatch(box, /<a |tel:|mailto:/);
    assert.equal(missing(done)[0], REMINDER);
  });

  it("聯絡資料只出現在聯絡區塊，頁尾不再重複", async () => {
    const { site } = await create({ prompt: PROMPTS.food, contact: "0912-345-678", address: "民生路一號", hours: "十點到六點" });
    assert.equal(count(site, '<dl class="info">'), 1);
    const footer = site.slice(site.indexOf('<footer class="bottom'));
    assert.ok(footer.length > 100);
    assert.doesNotMatch(footer, /<dl|<dt|0912|tel:|民生路|十點|台南|每週一/);
    for (const text of ["0912-345-678", "民生路一號", "十點到六點", "每週一"]) assert.equal(count(site, text), 1, text);
    // 頁尾只有名稱、選單，以及回後台的連結。
    assert.deepEqual(hrefs(footer), [...AXES.order[(await chosen(PROMPTS.food)).look.order].list.filter((id) => id !== "gallery").map((id) => `#${id}`), HOME]);
  });

  // [客戶填的字, 標籤, 連結, 顯示的字, 按鈕上的字]
  const LINKS = [
    ["0912-345-678", "電話", "tel:0912345678", "0912-345-678", "撥打電話"],
    ["+886 912 345 678", "電話", "tel:+886912345678", "+886 912 345 678", "撥打電話"],
    ["(02) 2345-6789", "電話", "tel:0223456789", "(02) 2345-6789", "撥打電話"],
    ["hello@alley.coffee", "Email", "mailto:hello@alley.coffee", "hello@alley.coffee", "寄 Email"],
    ["a.b+c@ex-ample.com.tw", "Email", "mailto:a.b+c@ex-ample.com.tw", "a.b+c@ex-ample.com.tw", "寄 Email"],
    ["IG：@alleycoffee", "IG", "https://www.instagram.com/alleycoffee/", "@alleycoffee", "到 IG 看看"],
    ["ig: alley.coffee_tw", "IG", "https://www.instagram.com/alley.coffee_tw/", "@alley.coffee_tw", "到 IG 看看"],
    ["Instagram: Alley", "IG", "https://www.instagram.com/Alley/", "@Alley", "到 IG 看看"],
    ["IG@alley", "IG", "https://www.instagram.com/alley/", "@alley", "到 IG 看看"],
    ["IG：@abc", "IG", "https://www.instagram.com/abc/", "@abc", "到 IG 看看"],
    ["IG：explorer", "IG", "https://www.instagram.com/explorer/", "@explorer", "到 IG 看看"],
    ["LINE：alley123", "LINE", "https://line.me/ti/p/~alley123", "alley123", "加 LINE"],
    ["LINE: a_1", "LINE", "https://line.me/ti/p/~a_1", "a_1", "加 LINE"],
    // 前面有 @ 的是官方帳號，網址寫法不同。
    ["line id: @alley-shop", "LINE", "https://line.me/R/ti/p/@alley-shop", "@alley-shop", "加 LINE"],
    ["LINE@shop", "LINE", "https://line.me/R/ti/p/@shop", "@shop", "加 LINE"],
  ];

  it("電話、Email、IG、LINE 四種寫法做成可以直接點的連結，網址由我們自己組", async () => {
    for (const [contact, label, href, text, action] of LINKS) {
      const { site } = await create({ prompt: PROMPTS.none, contact });
      const external = href.startsWith("https://") ? ' rel="noopener noreferrer"' : "";
      assert.ok(site.includes(`<dl class="info">${row(label, `<a href="${href}"${external}>${text}</a>`)}</dl>`), contact);
      // 按鈕的 class 跟著風格，網址與文字不會。
      assert.equal(count(site.replace(/<a class="[a-z -]+" href=/g, "<a href="), `<a href="${href}"${external}>${action}<span aria-hidden="true"> →</span></a>`), 1, contact);
      // 多出來的連結就只有這一個網址（資訊列與按鈕各一次），標籤不再寫「聯絡方式」。
      assert.deepEqual(hrefs(site).filter((link) => !FIXED.test(link)), [href, href], contact);
      assert.ok(!site.includes("<dt>聯絡方式</dt>"), contact);
      assert.doesNotMatch(site, /target=/);
    }
  });

  it("外部連結只會連到 instagram.com 與 line.me，而且都帶 rel", async () => {
    for (const [contact, , href] of LINKS.filter((entry) => entry[2].startsWith("https://"))) {
      const { site } = await create({ prompt: PROMPTS.service, contact });
      assert.match(href, /^https:\/\/(www\.instagram\.com\/[A-Za-z0-9._]+\/|line\.me\/ti\/p\/~[A-Za-z0-9._-]+|line\.me\/R\/ti\/p\/@[A-Za-z0-9._-]+)$/);
      assert.equal(count(site, `href="${href}" rel="noopener noreferrer"`), 2, contact);
      assert.equal(count(site, "rel="), 2 + count(site, 'rel="stylesheet"') + count(site, 'rel="preconnect"') + count(site, 'rel="icon"'));
    }
  });

  // 「回上一層」的路徑片段（斜線、兩個點、斜線）。拆開寫，scripts/check-boundaries.mjs 才不會把測試資料當成引用上層資料夾。
  const UP = `/${".".repeat(2)}/`;
  // 整個值沒有完全符合四種寫法之一的，一律只顯示文字。[客戶填的字, 整理後顯示的字（一樣時省略）]
  const PLAIN = [
    ["javascript:alert(1)"],
    ["JAVASCRIPT:alert(1)//@a.co"],
    ["data:text/html,<script>alert(1)</script>"],
    ["https://evil.test/login"],
    ["http://evil.test"],
    ["//evil.test/x"],
    ["www.evil.test"],
    ["tel:0912345678"],
    ["mailto:a@b.co"],
    ["a@b.co?bcc=x"],
    ["a@b.co?subject=hi&body=x"],
    ["a@b.co,c@d.co"],
    ["a@b.co%0Abcc:x@y.co"],
    ["a@b.co\nbcc: x@y.co", "a@b.co bcc: x@y.co"],
    ["a@b.co\r\nContent-Type: text/html", "a@b.co Content-Type: text/html"],
    ["a..b@c.co"],
    ["a@b"],
    ["<a@b.co>"],
    [`a@b.co${UP}x`],
    [`IG：@a${UP}b`],
    ["IG: a%2F..%2Fb"],
    ["IG：https://evil.test/a"],
    ["IG：@a?next=//evil.test"],
    ["IG：@a#b"],
    ["IG: a..b"],
    ["IG：@.a"],
    ["IG：@a\n/evil", "IG：@a /evil"],
    ["IG：@ſhop"],
    ["instagram.com/evil"],
    // 前綴後面沒有冒號或 @ 的是一般句子，不是帳號。
    ["IG me"],
    ["ig name"],
    ["ig alley.coffee_tw"],
    ["Instagram alley"],
    ["line me"],
    ["LINE alley"],
    ["LINE ID alley"],
    // IG 帳號至少 3 個字；Instagram 自己的頁面不是帳號。
    ["IG：@ab"],
    ["IG@ab"],
    ...["explore", "accounts", "about", "developer", "direct", "reels", "stories", "legal", "privacy", "press", "api"].map((word) => [`IG：${word}`]),
    ["IG：@Explore"],
    ["Instagram: REELS"],
    // LINE 帳號至少要有一個英數字。
    ["LINE：--"],
    ["LINE: ._."],
    ["LINE：@-"],
    ["LINE@.."],
    [`LINE：a${UP}b`],
    ["LINE: ab%0d%0a"],
    ["LINE：https://evil.test"],
    ["LINE: ab?x=1"],
    ["LINE ID"],
    ["line.me/ti/p/~abc"],
    ["０９１２３４５６７８"],
    ["0912-345-678 或 LINE abc"],
    ["0912345678#123"],
    ["0912345678;ext=1"],
    ["0912345678,,1"],
    ["+886+912345678"],
    ["%30912345678"],
    ["12345"],
    ["1234567890123456"],
  ];

  it("其他寫法（網址、夾帶參數、換行或百分比編碼的把戲、全形數字）只顯示文字，不做成連結", async () => {
    for (const [contact, shown = contact] of PLAIN) {
      const { site } = await create({ prompt: PROMPTS.none, contact });
      assert.ok(site.includes(`<dl class="info">${row("聯絡方式", esc(shown))}</dl>`), contact);
      for (const link of hrefs(site)) assert.match(link, FIXED, contact);
      assert.doesNotMatch(site, /撥打電話|寄 Email|到 IG 看看|加 LINE|rel="noopener/, contact);
    }
  });

  it("對不到範例時，客戶填了聯絡方式就不再提醒，沒填也只提醒一次", async () => {
    const filled = await create({ prompt: PROMPTS.none, contact: "0912-345-678" });
    assert.ok(filled.site.includes('href="tel:0912345678"'));
    assert.deepEqual(missing(filled.done).filter((item) => item.includes("聯絡方式")), []);
    const empty = await create({ prompt: PROMPTS.none });
    assert.deepEqual(missing(empty.done).filter((item) => item.includes("聯絡方式")), [REMINDER]);
  });
});

describe("地址與營業時間（選填）", () => {
  const address = "台南市中西區民生路 1 號";
  const hours = "週二到週日 10:00–18:00";

  it("有填就照客戶寫的放進資訊區塊，完成頁不再提醒這兩項", async () => {
    const { done, site } = await create({ prompt: PROMPTS.food, address, hours });
    assert.ok(site.includes(`<dl class="info">${row("公休日", "每週一")}${row("地址", address)}${row("營業時間", hours)}</dl>`));
    // 客戶自己填了地址，範例裡的「所在地」就不再放，免得兩邊對不上。
    assert.ok(!site.includes("所在地"));
    assert.deepEqual(missing(done), [REMINDER, "價格"]);
    const neither = await create({ prompt: PROMPTS.food });
    assert.deepEqual(missing(neither.done), [REMINDER, "地址", "營業時間", "價格"]);
    assert.ok(!neither.site.includes("<dt>地址</dt>") && !neither.site.includes("<dt>營業時間</dt>"));
  });

  it("只填其中一項，另一項照樣提醒；聯絡方式排在最後", async () => {
    const onlyAddress = await create({ prompt: PROMPTS.food, address });
    assert.deepEqual(missing(onlyAddress.done), [REMINDER, "營業時間", "價格"]);
    const onlyHours = await create({ prompt: PROMPTS.food, hours, contact: "hello@alley.coffee" });
    assert.deepEqual(missing(onlyHours.done), ["地址", "價格"]);
    assert.ok(onlyHours.site.includes(`<dl class="info">${row("所在地", "台南")}${row("公休日", "每週一")}${row("營業時間", hours)}${row("Email", '<a href="mailto:hello@alley.coffee">hello@alley.coffee</a>')}</dl>`));
  });

  it("對不到範例時，只填地址或時間也會有聯絡區塊", async () => {
    const { done, site } = await create({ prompt: PROMPTS.none, hours });
    assert.ok(section(site, "contact"));
    assert.ok(site.includes('<h2 id="contact">聯絡資訊</h2>'));
    assert.ok(site.includes(`<dl class="info">${row("服務時間", hours)}</dl>`));
    assert.match(site, /<a class="[a-z -]+" href="#contact">聯絡我們/);
    assert.deepEqual(missing(done), [REMINDER, "服務或產品", "關於你的介紹"]);
  });

  it("太長：400，退回表單，四個欄位都留著，「想多填一點」保持展開", async () => {
    const long = "址".repeat(EXTRA_MAX + 1);
    for (const [field, label] of [["address", "地址或地區"], ["hours", "營業／服務時間"]]) {
      const fields = { prompt: PROMPTS.none, contact: "IG：@a", address: "台南", hours: "每天", [field]: long };
      const response = await post(fields);
      assert.equal(response.status, 400, field);
      assert.equal(response.headers["set-cookie"], undefined);
      assert.match(response.text, /role="alert"/);
      assert.ok(response.text.includes(`${label}最多 ${EXTRA_MAX} 個字，現在是 ${EXTRA_MAX + 1} 個字。`), field);
      assert.ok(response.text.includes(`>${PROMPTS.none}</textarea>`));
      assert.ok(response.text.includes('name="contact" maxlength="60" value="IG：@a"'));
      assert.ok(response.text.includes(`name="address" maxlength="${EXTRA_MAX}" value="${fields.address}"`));
      assert.ok(response.text.includes(`name="hours" maxlength="${EXTRA_MAX}" value="${fields.hours}"`));
      assert.ok(response.text.includes("<details open>"));
    }
    // 兩個都太長時，先講地址。
    const both = await post({ prompt: PROMPTS.none, address: long, hours: long });
    assert.ok(both.text.includes("地址或地區最多"));
    assert.ok(!both.text.includes("營業／服務時間最多"));
  });

  it("剛好在上限內可以生成", async () => {
    const full = await create({ prompt: PROMPTS.none, address: "址".repeat(EXTRA_MAX), hours: "😀".repeat(EXTRA_MAX) });
    assert.ok(full.site.includes(row("服務地區", "址".repeat(EXTRA_MAX))));
    assert.ok(full.site.includes(row("服務時間", "😀".repeat(EXTRA_MAX))));
  });

  it("惡意內容只會變成文字，網址不會變成連結", async () => {
    const { done, site } = await create({ prompt: PROMPTS.none, address: `"><script>alert(3)</script>`, hours: "https://evil.test/a?b=1&c=2" });
    for (const html of [ownerDone(done), site]) assert.doesNotMatch(html, /<script|<\/script/i);
    assert.ok(site.includes(row("服務地區", "&quot;&gt;&lt;script&gt;alert(3)&lt;/script&gt;")));
    assert.ok(site.includes(row("服務時間", "https://evil.test/a?b=1&amp;c=2")));
    for (const link of hrefs(site)) assert.match(link, FIXED);
  });

  it("標籤跟著版型走；客戶填了，範例裡的地區與時間就不再放", async () => {
    const food = await create({ prompt: PROMPTS.food, address, hours });
    assert.ok(food.site.includes(`${row("地址", address)}${row("營業時間", hours)}</dl>`));
    const service = await create({ prompt: PROMPTS.service, address, hours });
    assert.ok(service.site.includes(`<dl class="info">${row("服務地區", address)}${row("服務時間", hours)}</dl>`));
    assert.ok(!service.site.includes("服務範圍"));
    const portfolio = await create({ prompt: PROMPTS.portfolio, address, hours });
    assert.ok(portfolio.site.includes(`<dl class="info">${row("所在地", address)}${row("方便聯絡的時間", hours)}</dl>`));
    // 只填一項，範例裡的另一項留著。
    const onlyAddress = await create({ prompt: PROMPTS.service, address });
    assert.ok(onlyAddress.site.includes(`<dl class="info">${row("服務時間", "週一到週六")}${row("服務地區", address)}</dl>`));
    const onlyHours = await create({ prompt: PROMPTS.service, hours });
    assert.ok(onlyHours.site.includes(`<dl class="info">${row("服務範圍", "大台北地區")}${row("服務時間", hours)}</dl>`));
  });

  it("寫成一串數字的營業時間或地址不會被當成電話：只有「聯絡方式」那一列會做成連結", async () => {
    for (const value of ["0900-1800", "1000 1800", "(10) 00-1800", "hello@alley.coffee", "IG：@alleycoffee", "LINE：alley123"]) {
      for (const [field, label] of [["hours", "服務時間"], ["address", "服務地區"]]) {
        const { site } = await create({ prompt: PROMPTS.none, [field]: value });
        assert.ok(site.includes(`<dl class="info">${row(label, value)}</dl>`), value);
        for (const link of hrefs(site)) assert.match(link, FIXED, value);
        assert.doesNotMatch(site, /tel:|mailto:|撥打電話|寄 Email|到 IG 看看|加 LINE|rel="noopener/, value);
      }
    }
    // 三欄都填電話的寫法，也只有聯絡方式那一列是連結，按鈕只有一顆。
    const { site } = await create({ prompt: PROMPTS.none, address: "0911-111-111", hours: "0922-222-222", contact: "0933-333-333" });
    assert.ok(site.includes(`<dl class="info">${row("服務地區", "0911-111-111")}${row("服務時間", "0922-222-222")}${row("電話", '<a href="tel:0933333333">0933-333-333</a>')}</dl>`));
    assert.deepEqual(hrefs(site).filter((link) => !FIXED.test(link)), ["tel:0933333333", "tel:0933333333"]);
  });
});

describe("客戶填的內容只會變成文字", () => {
  const prompt = `<script>alert(1)</script><img src=x onerror=alert(1)>"'& javascript:alert(1)`;
  const contact = `"><script>alert(2)</script><a href=javascript:alert(2)>`;
  const hostile = /<script|<\/script|<img|<a href=javascript|href="javascript:/i;
  const lead = "&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp; javascript:alert(1)";

  it("惡意的介紹與聯絡方式在完成頁與網站上都被轉成文字", async () => {
    const { done, guest, site } = await create({ prompt, contact });
    // 建立者的完成頁有一支固定的腳本；網站上的 <img> 只有我們自己放的示意照片（create() 裡的 cleanSite() 逐一檢查過）。
    assert.doesNotMatch(ownerDone(done), hostile);
    assert.doesNotMatch(guest, hostile);
    assert.doesNotMatch(site.replace(/<img src="\/_z\/stock\/[a-z0-9-]+\.jpg" /g, ""), hostile);
    assert.deepEqual(srcs(site), ["/_z/stock/service-1.jpg"]);
    assert.ok(done.includes("「&lt;script&gt;alert(1)」"));
    assert.ok(site.includes("<title>&lt;script&gt;alert(1)</title>"));
    assert.match(site, h1(["&lt;script&gt;alert\\(1\\)"]));
    assert.ok(site.includes(`<p class="lead">${lead}</p>`));
    assert.equal(count(site, row("聯絡方式", "&quot;&gt;&lt;script&gt;alert(2)&lt;/script&gt;&lt;a href=javascript:alert(2)&gt;")), 1);
  });

  it("分享用的標題與說明（og:*、description）也一樣", async () => {
    const { site } = await create({ prompt, contact });
    assert.ok(site.includes(`<meta name="description" content="${lead}">`));
    assert.ok(site.includes(`<meta property="og:description" content="${lead}">`));
    assert.ok(site.includes('<meta property="og:title" content="&lt;script&gt;alert(1)">'));
    assert.ok(site.includes('<meta property="og:site_name" content="&lt;script&gt;alert(1)">'));
    const head = site.slice(0, site.indexOf("</head>"));
    assert.equal(count(head, "<meta "), 8);
    assert.doesNotMatch(head, /content="[^"]*[<>]/);
  });

  it("網站上的連結只有頁內錨點、樣式、小圖示、字體與後台首頁", async () => {
    for (const fields of [{ prompt, contact }, { prompt: `${PROMPTS.food}${prompt}`, contact, address: contact, hours: prompt.slice(0, EXTRA_MAX) }]) {
      const { site } = await create(fields);
      const links = hrefs(site);
      assert.ok(links.length > 3);
      for (const link of links) assert.match(link, FIXED);
      // 圖片只有內建的示意照片，客戶寫的 src=x 只是文字。
      assert.ok(srcs(site).length >= 1);
      for (const src of srcs(site)) assert.match(src, /^\/_z\/stock\/(food|service)-[12]\.jpg$/);
    }
  });

  it("表單退回時，惡意內容也只會變成文字", async () => {
    const response = await post({ prompt: `</textarea>${prompt}${"長".repeat(PROMPT_MAX)}`, contact, address: contact, hours: `'><img src=x>` });
    assert.equal(response.status, 400);
    assert.doesNotMatch(response.text, hostile);
    assert.equal(count(response.text, "</textarea>"), 1);
    assert.ok(response.text.includes(">&lt;/textarea&gt;&lt;script&gt;alert(1)&lt;/script&gt;"));
    const value = 'value="&quot;&gt;&lt;script&gt;alert(2)&lt;/script&gt;&lt;a href=javascript:alert(2)&gt;"';
    assert.equal(count(response.text, value), 2);
    assert.ok(response.text.includes('value="&#39;&gt;&lt;img src=x&gt;"'));
  });
});

describe("表單檢查", () => {
  it("沒寫介紹：400，退回表單並留著其他欄位", async () => {
    for (const value of ["", "   ", "\u200b\u0000\n"]) {
      const response = await post({ prompt: value, contact: "0912-345-678", address: "台南", hours: "每天" });
      assert.equal(response.status, 400);
      assert.match(response.text, /role="alert"/);
      assert.match(response.text, /<form method="post" action="\/">/);
      assert.ok(response.text.includes('name="contact" maxlength="60" value="0912-345-678"'));
      assert.ok(response.text.includes('name="address" maxlength="60" value="台南"'));
      assert.ok(response.text.includes('name="hours" maxlength="60" value="每天"'));
    }
    assert.equal((await post({ contact: "只有聯絡方式" })).status, 400);
  });

  it("介紹太長：400，退回表單並留著兩個欄位", async () => {
    const prompt = "長".repeat(PROMPT_MAX + 1);
    const response = await post({ prompt, contact: "IG：@a" });
    assert.equal(response.status, 400);
    assert.match(response.text, /role="alert"/);
    assert.ok(response.text.includes(`介紹最多 ${PROMPT_MAX} 個字，現在是 ${PROMPT_MAX + 1} 個字。`));
    assert.ok(response.text.includes(`>${prompt}</textarea>`));
    assert.ok(response.text.includes('value="IG：@a"'));
    // 沒填地址與時間時，「想多填一點」維持收合。
    assert.ok(!response.text.includes("<details open>"));
  });

  it("聯絡方式太長：400，退回表單並留著兩個欄位", async () => {
    const contact = "9".repeat(CONTACT_MAX + 1);
    const response = await post({ prompt: PROMPTS.none, contact });
    assert.equal(response.status, 400);
    assert.match(response.text, /role="alert"/);
    assert.ok(response.text.includes(`聯絡方式最多 ${CONTACT_MAX} 個字，現在是 ${CONTACT_MAX + 1} 個字。`));
    assert.ok(response.text.includes(`>${PROMPTS.none}</textarea>`));
    assert.ok(response.text.includes(`value="${contact}"`));
  });

  it("剛好在上限內可以生成（中文與表情符號都算一個字）", async () => {
    const full = await create({ prompt: "長".repeat(PROMPT_MAX), contact: "絡".repeat(CONTACT_MAX) });
    assert.equal(count(full.site, `<dd>${"絡".repeat(CONTACT_MAX)}</dd>`), 1);
    assert.equal((await post({ prompt: "😀".repeat(PROMPT_MAX), contact: "😀".repeat(CONTACT_MAX) })).status, 303);
  });

  it("不是一般表單：400", async () => {
    const json = await send(BASE, "/", { method: "POST", headers: { ...SAME, "content-type": "application/json" }, body: `{"prompt":"a"}` });
    assert.equal(json.status, 400);
    assert.match(json.text, /role="alert"/);
    assert.ok(json.text.includes(TOO_BIG));
    const multipart = await send(BASE, "/", { method: "POST", headers: { ...SAME, "content-type": "multipart/form-data; boundary=x" }, body: "--x--" });
    assert.equal(multipart.status, 400);
    assert.equal((await send(BASE, "/", { method: "POST", headers: SAME, body: "prompt=a" })).status, 400);
    const charset = await send(BASE, "/", { method: "POST", headers: { ...SAME, "content-type": `${FORM}; charset=UTF-8` }, body: `prompt=${encodeURIComponent(PROMPTS.none)}` });
    assert.equal(charset.status, 303);
  });

  it("整份內容超過上限：400；剛好在上限內會往下檢查每個欄位", async () => {
    const body = (size) => `prompt=${"x".repeat(size - "prompt=".length)}`;
    const over = await send(BASE, "/", { method: "POST", headers: { ...SAME, "content-type": FORM }, body: body(BODY_MAX + 1) });
    assert.equal(over.status, 400);
    assert.ok(over.text.includes(TOO_BIG));
    // 太大的內容不會被放回表單裡。
    assert.ok(!over.text.includes("xxxx"));
    assert.equal((await post({ prompt: "x".repeat(20000) })).status, 400);
    const edge = await send(BASE, "/", { method: "POST", headers: { ...SAME, "content-type": FORM }, body: body(BODY_MAX) });
    assert.equal(edge.status, 400);
    assert.ok(!edge.text.includes(TOO_BIG));
    assert.ok(edge.text.includes(`介紹最多 ${PROMPT_MAX} 個字，現在是 ${BODY_MAX - "prompt=".length} 個字。`));
  });

  it("沒寫清楚長度的分段上傳（chunked）：400，再小也不收", async () => {
    const response = await send(BASE, "/", {
      method: "POST",
      headers: { ...SAME, "content-type": FORM, "transfer-encoding": "chunked" },
      body: `prompt=${encodeURIComponent(PROMPTS.none)}`,
    });
    assert.equal(response.status, 400);
    assert.ok(response.text.includes(TOO_BIG));
    assert.equal(response.headers["set-cookie"], undefined);
  });

  it("介紹被切成名稱或引言時，不會把一個字切成兩半", async () => {
    const { done, site } = await create({ prompt: `${"一".repeat(15)}😀二三` });
    for (const html of [done, site]) assert.ok(!html.includes("\ufffd"));
    assert.ok(site.includes(`<title>${"一".repeat(15)}😀</title>`));
    const long = await create({ prompt: `店 ${"😀".repeat(120)}` });
    assert.ok(!long.site.includes("\ufffd"));
    assert.ok(long.site.includes(`>店 ${"😀".repeat(88)}</p>`));
  });
});

describe("不接受別的網站代送表單", () => {
  const fields = { prompt: PROMPTS.none };
  const sub = `http://site-abcdefgh.${BASE}`;

  it("沒有任何來源標頭：403", async () => {
    const response = await post(fields, {});
    assert.equal(response.status, 403);
    assert.equal(response.headers["set-cookie"], undefined);
    assert.equal(response.text, "");
  });

  it("Sec-Fetch-Site 不是 same-origin（cross-site、same-site、none）一律 403，Origin 對了也一樣", async () => {
    for (const from of ["cross-site", "same-site", "none", "SAME-ORIGIN", "same-origin, same-origin"]) {
      for (const origin of [undefined, HOME, "null", "http://evil.test", sub]) {
        const headers = { "sec-fetch-site": from, ...(origin === undefined ? {} : { origin }) };
        const response = await post(fields, headers);
        assert.equal(response.status, 403, JSON.stringify(headers));
        assert.equal(response.headers["set-cookie"], undefined);
        assert.equal(response.text, "");
      }
    }
  });

  it("Origin 不是後台自己（null、別的網站、客戶的子網域、差一點點的寫法）一律 403，Sec-Fetch-Site 對了也一樣", async () => {
    // 「只差在 http/https 或寫出預設的連接埠」這兩種在這裡測不到：wrangler dev 前面的代理會把標頭裡的網址改寫成
    // 它自己看到的樣子，正式環境沒有這層。這兩種放在下面 sameOrigin() 的測試裡。
    for (const origin of ["null", "http://evil.test", sub, `${HOME}/`, `${HOME}:8787`, HOME.toUpperCase(), `${HOME}.evil.test`, `http://evil.test/${HOME}`, `${HOME} http://evil.test`, BASE]) {
      for (const headers of [{ origin }, { origin, "sec-fetch-site": "same-origin" }]) {
        const response = await post(fields, headers);
        assert.equal(response.status, 403, JSON.stringify(headers));
        assert.equal(response.headers["set-cookie"], undefined);
        assert.equal(response.text, "");
      }
    }
  });

  it("自己網站送出的表單可以：same-origin（Origin 沒有或正確），或舊瀏覽器只有正確的 Origin", async () => {
    for (const headers of [{ "sec-fetch-site": "same-origin" }, { origin: HOME, "sec-fetch-site": "same-origin" }, { origin: HOME }]) {
      assert.equal((await post(fields, headers)).status, 303, JSON.stringify(headers));
    }
  });

  it("檢查來源在讀內容之前：被拒絕的請求不管內容對不對都是 403", async () => {
    for (const init of [
      { headers: { "content-type": "application/json", origin: "null" }, body: "{}" },
      { headers: { "content-type": FORM, "sec-fetch-site": "cross-site" }, body: "x".repeat(BODY_MAX + 1) },
      { headers: {} },
    ]) {
      assert.equal((await send(BASE, "/", { method: "POST", ...init })).status, 403);
    }
  });

  it("讀取（GET）不需要來源標頭", async () => {
    for (const headers of [{}, { origin: "null" }, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "none" }]) {
      assert.equal((await send(BASE, "/", { headers })).status, 200);
    }
  });
});

describe("網址與方法", () => {
  it("不存在或奇怪的網址一律找不到", async () => {
    const { slug } = await create({ prompt: PROMPTS.none });
    for (const [host, path] of [
      [`site-nothere1.${BASE}`, "/"],
      [`site-nothere1.${BASE}`, "/_z/icon.svg"],
      [`a.b.${BASE}`, "/"],
      [`${slug}.x.${BASE}`, "/"],
      [`UPPER_case.${BASE}`, "/"],
      ["evil.test", "/"],
      [`${BASE}.evil.test`, "/"],
      [`evil${BASE}`, "/"],
      [`${slug}.${BASE}`, "/other"],
      [`${slug}.${BASE}`, "/done/" + slug],
      [`${slug}.${BASE}`, "/_z/icon.svg/"],
      [`${slug}.${BASE}`, "/_z/icon.png"],
      [`${slug}.${BASE}`, "/favicon.ico"],
      [BASE, "/_z/icon.svg"],
      [BASE, "/done/site-nothere1"],
      [BASE, "/done/"],
      [BASE, `/done/${slug}/x`],
      [BASE, "/admin"],
    ]) {
      const response = await send(host, path);
      assert.equal(response.status, 404, `${host}${path}`);
      assert.ok(response.text.includes("找不到這個網站"));
    }
    // 網址不分大小寫。
    assert.equal((await send(`${slug}.${BASE}`.toUpperCase())).status, 200);
  });

  it("客戶的網站只能讀取", async () => {
    const { slug } = await create({ prompt: PROMPTS.none });
    for (const path of ["/", "/_z/icon.svg"]) {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const response = await send(`${slug}.${BASE}`, path, { method, headers: { ...SAME, "content-type": FORM }, body: "prompt=a" });
        assert.equal(response.status, 405, `${method} ${path}`);
        assert.equal(response.headers["set-cookie"], undefined);
      }
      assert.equal((await send(`${slug}.${BASE}`, path, { method: "HEAD" })).status, 200);
    }
  });

  it("後台只收 GET 與 POST，POST 只有首頁、上傳照片（/done/<名稱>/photo）與拿掉照片（/done/<名稱>/photo/remove）收", async () => {
    const { slug } = await create({ prompt: PROMPTS.none });
    // 照片的兩個網址只收 POST；客戶的網域沒有這兩個網址；多一層路徑也沒有。
    for (const path of [`/done/${slug}/photo`, `/done/${slug}/photo/remove`]) {
      assert.equal((await send(BASE, path)).status, 404, path);
      assert.equal((await send(`${slug}.${BASE}`, path, { method: "POST", headers: { ...SAME, "content-type": FORM }, body: "slot=hero" })).status, 404, path);
    }
    assert.equal((await send(BASE, `/done/${slug}/photo/remove/x`, { method: "POST", headers: { ...SAME, "content-type": FORM }, body: "slot=hero" })).status, 404);
    for (const method of ["PUT", "PATCH", "DELETE"]) assert.equal((await send(BASE, "/", { method, headers: SAME })).status, 405, method);
    const response = await send(BASE, `/done/${slug}`, { method: "POST", headers: { ...SAME, "content-type": FORM }, body: "prompt=a" });
    assert.equal(response.status, 404);
    assert.equal((await send(BASE, `/done/${slug}`, { method: "POST", headers: { "content-type": FORM }, body: "prompt=a" })).status, 403);
  });
});

describe("每一頁的安全設定", () => {
  // forms：後台的表單頁與完成頁。sites：客戶的網站。lost：兩邊的「找不到」。
  // owners：建立者（帶著認領 Cookie）看到的完成頁，是唯一有腳本的頁面；forms 也包含它們。
  let forms;
  let owners;
  let sites;
  let hosts;
  let lost;
  before(async () => {
    const made = [];
    for (const prompt of Object.values(PROMPTS)) made.push(await create({ prompt, contact: "0912-345-678" }));
    forms = [await send(BASE), await post({ prompt: "" }), await post({ prompt: PROMPTS.none, address: "址".repeat(EXTRA_MAX + 1) })];
    owners = [];
    for (const { location, cookie } of made) {
      owners.push(await send(BASE, location, { headers: { cookie } }));
      // 別人拿到完成頁的網址、拿別的網站的 Cookie 來看：都不是建立者。
      forms.push(await send(BASE, location), await send(BASE, location, { headers: { cookie: made.find((other) => other.cookie !== cookie).cookie } }));
    }
    forms.push(...owners);
    hosts = made.map(({ slug }) => `${slug}.${BASE}`);
    sites = await Promise.all(hosts.map((host) => send(host)));
    lost = [await send(BASE, "/nothing"), await send(`site-nothere1.${BASE}`), await send(`${made[0].slug}.${BASE}`, "/nothing")];
    assert.deepEqual([forms.length, owners.length, sites.length, lost.length], [15, 4, 4, 3]);
  });

  it("標頭禁止腳本、外部資源只開放 Google Fonts；只有建立者的完成頁多開「自己網域下的腳本」", () => {
    const base = forms[0].headers["content-security-policy"];
    for (const response of [...forms, ...sites, ...lost]) {
      const owner = owners.includes(response);
      const policy = response.headers["content-security-policy"];
      // 建立者的完成頁：和其他後台頁面一模一樣，只在最後多一條 script-src 'self'。其他頁面完全沒有 script-src。
      if (owner) assert.equal(policy, `${base}; script-src 'self'`);
      else assert.doesNotMatch(policy, /script-src/);
      assert.equal(count(policy, "script-src"), owner ? 1 : 0);
      assert.match(policy, /default-src 'none'/);
      assert.match(policy, /form-action 'self'/);
      assert.match(policy, /base-uri 'none'/);
      assert.match(policy, /frame-ancestors 'none'/);
      assert.doesNotMatch(policy, /unsafe|\*|data:|blob:|connect-src|strict-dynamic|nonce-|sha\d+-/);
      // 唯一的第三方：Google Fonts（樣式來自 googleapis，字體檔來自 gstatic）。
      assert.deepEqual(policy.match(/https?:\/\/[^\s;]+/g), ["https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
      assert.match(policy, /style-src 'self' https:\/\/fonts\.googleapis\.com(;|$)/);
      assert.match(policy, /font-src https:\/\/fonts\.gstatic\.com(;|$)/);
      assert.equal(response.headers["x-content-type-options"], "nosniff");
      assert.equal(response.headers["cache-control"], "no-store");
      assert.match(response.headers["content-type"], /^text\/html; charset=utf-8/i);
    }
  });

  it("圖片只有客戶的網站開放，而且只能是自己網域下的（給小圖示用）", () => {
    for (const response of sites) assert.match(response.headers["content-security-policy"], /; img-src 'self'$/);
    for (const response of [...forms, ...lost]) assert.doesNotMatch(response.headers["content-security-policy"], /img-src/);
  });

  it("Referrer-Policy：後台的表單頁與完成頁是 same-origin，客戶的網站與找不到的頁面是 no-referrer", () => {
    // 後台要 same-origin，瀏覽器送出表單時才會帶真正的 Origin（no-referrer 會變成 Origin: null，被擋下來）。
    for (const response of forms) assert.equal(response.headers["referrer-policy"], "same-origin");
    for (const response of [...sites, ...lost]) assert.equal(response.headers["referrer-policy"], "no-referrer");
  });

  it("頁面裡沒有腳本、行內樣式、事件屬性或外部圖片；唯一的腳本是建立者完成頁的 /_z/upload.js", () => {
    // 後台的頁面與「找不到」：沒有圖片。只有建立者的完成頁有一支腳本，而且是固定的那一行。
    for (const response of [...forms, ...lost]) {
      const text = owners.includes(response) ? ownerDone(response.text) : response.text;
      assert.doesNotMatch(text, /<script|<style|<iframe|<img|<object|<embed|<base|javascript:/i);
      assert.doesNotMatch(text, /\sstyle=|\son[a-z]+=|\ssrc=/i);
      assert.equal(text.includes("data-photo-form"), owners.includes(response));
    }
    // 客戶的網站：完全沒有腳本；圖片只有內建示意照片（與之後客戶上傳的），網址固定三種寫法。
    for (const { text } of sites) {
      cleanSite(text);
      assert.doesNotMatch(text, /upload\.js|data-photo-form|<form|<input|<select|<button/);
    }
    assert.ok(sites.some(({ text }) => text.includes("<img ")));
  });

  it("/_z/upload.js 只有後台有，客戶的網域拿不到；/_z/stock/ 的示意照片兩邊都只是靜態的 JPEG", async () => {
    const script = await send(BASE, "/_z/upload.js");
    assert.equal(script.status, 200);
    assert.match(script.headers["content-type"], /^text\/javascript; charset=utf-8/i);
    assert.equal(script.headers["x-content-type-options"], "nosniff");
    assert.equal(script.headers["cross-origin-resource-policy"], "same-origin");
    assert.equal(script.headers["set-cookie"], undefined);
    const host = hosts[0];
    assert.equal((await send(host, "/_z/upload.js")).status, 404);
    assert.equal((await send(host, "/_z/upload.js", { method: "POST", headers: SAME })).status, 404);
    for (const id of Object.keys(STOCK)) {
      for (const from of [host, BASE]) {
        const response = await send(from, `/_z/stock/${id}.jpg`);
        assert.equal(response.status, 200, `${from} ${id}`);
        assert.equal(response.headers["content-type"], "image/jpeg", id);
        assert.equal(response.headers["x-content-type-options"], "nosniff", id);
        assert.equal(response.headers["set-cookie"], undefined);
        assert.deepEqual([...response.bytes.subarray(0, 3)], [0xff, 0xd8, 0xff], id);
      }
    }
    // public/ 以外的檔案不會被當成靜態檔案送出去；清單上沒有的照片是找不到。
    for (const from of [host, BASE]) {
      for (const path of ["/_z/stock/nope.jpg", "/_z/stock/", "/_headers", "/wrangler.jsonc", "/package.json", "/src/index.js", "/migrations/0001_init.sql", "/_z/stock/food-1.jpg/x"]) {
        assert.equal((await send(from, path)).status, 404, `${from}${path}`);
      }
    }
  });

  it("樣式檔不載入任何外部資源", async () => {
    const paths = ["/_z/style.css", ...samples().map((content) => siteCssPath(content)), ...Object.keys(TEMPLATES).map((template) => siteCssPath(normalize({ ...samples()[0], template, ...compose(template, "樣式檔") })))];
    for (const path of paths) {
      const response = await send(BASE, path);
      assert.equal(response.status, 200, path);
      assert.match(response.headers["content-type"], /^text\/css/);
      assert.equal(response.headers["x-content-type-options"], "nosniff");
      assert.doesNotMatch(response.text, /url\(|@import|https?:|expression\(/i);
      // 沒有空白的長字（網址、一長串英數字）會自己折行，不會把版面撐破。
      if (path !== "/_z/style.css") assert.ok(response.text.includes(":where(.site) :is(h1,h2,h3,p,li,dd,dt,a,span){overflow-wrap:anywhere}"), path);
    }
  });

  it("客戶網站的樣式一個樣子一份：網址帶著樣子的代號與內容的雜湊，換了樣子不會拿到快取裡舊的那一份", async () => {
    const { slug, site } = await create({ prompt: PROMPTS.food });
    const { look, palette } = await chosen(PROMPTS.food);
    const key = lookKey("food", look, palette);
    // 頁面只連到自己那個樣子的樣式。
    const [path] = hrefs(site).filter((link) => link.startsWith("/_z/site"));
    assert.equal(hrefs(site).filter((link) => link.startsWith("/_z/site")).length, 1);
    assert.ok(path.startsWith(`/_z/site-${key}.`) && path.endsWith(".css"));
    for (const host of [BASE, `${slug}.${BASE}`]) {
      const response = await send(host, path);
      assert.equal(response.status, 200, host);
      assert.equal(response.text, siteCssFor(path).css);
      assert.equal(response.headers["content-type"], "text/css; charset=utf-8");
      // 網址上的雜湊就是內容：可以放心留很久。
      assert.equal(response.headers["cache-control"], "public, max-age=31536000, immutable");
      assert.equal(response.headers["set-cookie"], undefined);
      // 雜湊對不上（我們改過樣式之後，還開著的舊頁面）：照樣給現在的，但只留一下子。
      const stale = await send(host, `/_z/site-${key}.zz9.css`);
      assert.equal(stale.status, 200);
      assert.equal(stale.text, response.text);
      assert.equal(stale.headers["cache-control"], "public, max-age=300");
      // 舊的網址、不認得或不合規的代號、大小寫不對、後面多接東西：都是 404。
      const banned = lookKey("food", { ...look, hero: "vertical", type: "gothic", detail: "sticker" }, palette);
      assert.equal(valid("food", { ...look, hero: "vertical", type: "gothic", detail: "sticker" }, palette), false);
      for (const bad of ["/_z/site.css", "/_z/site-.css", "/_z/site-nope.css", "/_z/site-night.css", "/_z/site-vertical.css", `/_z/site-${key}.css`, `/_z/site-${key}.zz9.css/x`, `/_z/site-${key}.zz9`, `/_z/site-${key.toUpperCase()}.zz9.css`, `/_z/site-${banned}.zz9.css`, `/_z/site-${key.replace("food", "constructor")}.zz9.css`, "/_z/site-__proto__.zz9.css"]) {
        assert.equal((await send(host, bad)).status, 404, `${host}${bad}`);
      }
    }
    // 內容換成另一個樣子：頁面連到另一個網址，舊的那一份不會被拿來用。
    const other = normalize({ ...samples()[0], ...compose("food", "另一家店") });
    const html = await sitePage(other, HOME).text();
    assert.ok(html.includes(`href="${siteCssPath(other)}"`) && !html.includes(path));
  });
});

describe("分享預覽與小圖示", () => {
  it("客戶的網站有 og:* 與 theme-color，沒有 og:image；後台的頁面沒有", async () => {
    const { site, done } = await create({ prompt: PROMPTS.food });
    for (const meta of [
      '<meta property="og:type" content="website">',
      '<meta property="og:site_name" content="小巷咖啡">',
      '<meta property="og:title" content="小巷咖啡｜台南巷子裡的手沖咖啡與自家烘焙">',
      // 說明用主標題下面的引言。
      `<meta property="og:description" content="${samples()[0].hero.lead}">`,
      `<meta name="description" content="${samples()[0].hero.lead}">`,
      `<meta name="theme-color" content="${THEME[(await chosen(PROMPTS.food)).palette].brand}">`,
      '<link rel="icon" href="/_z/icon.svg" type="image/svg+xml">',
    ]) {
      assert.equal(count(site, meta), 1, meta);
    }
    assert.doesNotMatch(site, /og:image|og:url|twitter:/);
    for (const html of [done, (await send(BASE)).text, (await send(BASE, "/nothing")).text]) assert.doesNotMatch(html, /og:|theme-color|rel="icon"/);
    const plain = await create({ prompt: PROMPTS.none });
    assert.ok(plain.site.includes('<meta property="og:title" content="阿明的店">'));
    assert.ok(plain.site.includes(`<meta property="og:description" content="${PROMPTS.none}">`));
    assert.ok(plain.site.includes(`<meta name="theme-color" content="${THEME[(await chosen(PROMPTS.none)).palette].brand}">`));
  });

  it("沒有引言也沒有副標時，不放空的說明", async () => {
    const html = await sitePage(normalize({ name: "店", hero: { headline: ["標題"] } }), HOME).text();
    assert.ok(html.includes('<meta property="og:title" content="店">'));
    assert.doesNotMatch(html, /og:description|name="description"/);
    // 沒有引言但有副標：說明改用副標。
    const tagged = await sitePage(normalize({ name: "店", tagline: "巷子裡的店", hero: { headline: ["標題"] } }), HOME).text();
    assert.ok(tagged.includes('<meta property="og:description" content="巷子裡的店">') && tagged.includes('<meta name="description" content="巷子裡的店">'));
    assert.deepEqual(Object.keys(THEME).sort(), [...PALETTE_IDS].sort());
    for (const { brand, on } of Object.values(THEME)) for (const color of [brand, on]) assert.match(color, /^#[0-9a-f]{6}$/);
  });

  it("小圖示：品牌色的底加上名稱的第一個字", async () => {
    for (const [prompt, letter, template, shape] of [
      [PROMPTS.food, "小", "food", "<circle "],
      [PROMPTS.service, "晨", "service", "<rect "],
      [PROMPTS.portfolio, "林", "portfolio", "<circle "],
      ["😀樂園 賣開心", "😀", "service", "<rect "],
    ]) {
      const { palette } = await chosen(prompt);
      const { slug } = await create({ prompt });
      const response = await send(`${slug}.${BASE}`, "/_z/icon.svg");
      assert.equal(response.status, 200);
      assert.equal(response.headers["content-type"], "image/svg+xml; charset=utf-8");
      assert.equal(response.headers["content-security-policy"], "default-src 'none'; frame-ancestors 'none'");
      assert.equal(response.headers["x-content-type-options"], "nosniff");
      assert.equal(response.headers["cache-control"], "public, max-age=300");
      assert.equal(response.headers["set-cookie"], undefined);
      assert.ok(response.text.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'));
      assert.ok(response.text.endsWith(`fill="${THEME[palette].on}">${letter}</text></svg>`), prompt);
      assert.ok(response.text.includes(shape) && response.text.includes(`fill="${THEME[palette].brand}"`), prompt);
      assert.deepEqual(response.text.match(/<[a-z]+/g), ["<svg", shape.trim(), "<text"]);
      assert.doesNotMatch(response.text, /href|url\(|<script|<image|<foreignObject|<style|\son[a-z]+=|https?:\/\/(?!www\.w3\.org\/2000\/svg")/i);
    }
  });

  it("名稱用 < 或 & 開頭時，小圖示裡的字有轉成文字", async () => {
    for (const [prompt, letter] of [
      ["<script>alert(1)</script> 的店", "&lt;"],
      ["&Co 雜貨", "&amp;"],
      ['"引號" 的店', "&quot;"],
      ["'單引號' 的店", "&#39;"],
      ["> 的店", "&gt;"],
    ]) {
      const { slug, site } = await create({ prompt });
      const icon = (await send(`${slug}.${BASE}`, "/_z/icon.svg")).text;
      assert.ok(icon.endsWith(`>${letter}</text></svg>`), prompt);
      assert.deepEqual(icon.match(/<[a-z!?/]+/gi), ["<svg", "<rect", "<text", "</text", "</svg"], prompt);
      assert.doesNotMatch(icon, /&(?!lt;|gt;|amp;|quot;|#39;)/, prompt);
      // 網站上的名稱也轉成文字了。
      assert.ok(site.includes(`${letter}`) && !/<script>alert|<b>/.test(site), prompt);
    }
  });

  it("小圖示直接由內容算出來，壞資料也不會出錯", async () => {
    const content = normalize({ name: "<b>", template: "portfolio", style: "wall", palette: "moss", hero: { headline: ["標題"] } });
    assert.equal(content.palette, "moss");
    const svg = await siteIcon(content).text();
    assert.ok(svg.includes(`<circle cx="32" cy="32" r="32" fill="${THEME.moss.brand}"/>`));
    assert.ok(svg.endsWith(`fill="${THEME.moss.on}">&lt;</text></svg>`));
  });
});

describe("認領 Cookie", () => {
  it("只屬於後台這個網址，網頁讀不到，客戶的子網域也讀不到", async () => {
    const { slug, cookies, done, guest, site } = await create({ prompt: PROMPTS.none });
    assert.equal(cookies.length, 1);
    const [pair, ...attributes] = cookies[0].split("; ");
    const [name, secret] = pair.split("=");
    assert.equal(name, `__Host-claim-${slug}`);
    assert.match(secret, /^[0-9a-f]{64}$/);
    for (const attribute of ["Path=/", "Secure", "HttpOnly", "SameSite=Lax"]) assert.ok(attributes.includes(attribute), attribute);
    assert.ok(attributes.some((attribute) => /^Max-Age=[1-9]\d*$/.test(attribute)));
    assert.doesNotMatch(cookies[0], /domain/i);
    // 密鑰只放在 Cookie 裡，不會出現在任何頁面上。
    for (const html of [done, guest, site]) assert.ok(!html.includes(secret));
  });

  it("每個網站的密鑰都不一樣；沒建立成功就不發", async () => {
    const first = await create({ prompt: PROMPTS.none });
    const second = await create({ prompt: PROMPTS.none });
    assert.notEqual(first.cookies[0].split(";")[0].split("=")[1], second.cookies[0].split(";")[0].split("=")[1]);
    assert.equal((await post({ prompt: "" })).headers["set-cookie"], undefined);
    for (const response of [await send(BASE), await send(BASE, first.location), await send(BASE, first.location, { headers: { cookie: first.cookie } }), await send(`${first.slug}.${BASE}`)]) {
      assert.equal(response.headers["set-cookie"], undefined);
    }
  });
});

describe("完成頁「還沒提供的資料」只給建立的人看", () => {
  const TITLE = "網站上還沒有這些";
  let mine;
  let other;
  before(async () => {
    mine = await create({ prompt: PROMPTS.food });
    other = await create({ prompt: PROMPTS.portfolio });
  });
  const view = async (cookie) => (await send(BASE, mine.location, cookie === undefined ? {} : { headers: { cookie } })).text;
  const secret = (site) => site.cookie.split("=")[1];

  it("帶著這個網站的認領 Cookie：看得到清單", async () => {
    assert.ok(mine.done.includes(TITLE));
    assert.deepEqual(missing(mine.done), [REMINDER, "地址", "營業時間", "價格"]);
    // 和別的 Cookie 混在一起也認得。
    const mixed = await view(`a=1; ${other.cookie}; ${mine.cookie}; b=2`);
    assert.deepEqual(missing(mixed), [REMINDER, "地址", "營業時間", "價格"]);
  });

  it("沒有 Cookie：只看得到網址", async () => {
    assert.ok(!mine.guest.includes(TITLE));
    assert.ok(!mine.guest.includes('class="todo"'));
    assert.deepEqual(missing(mine.guest), []);
    for (const item of [REMINDER, "營業時間", "價格"]) assert.ok(!mine.guest.includes(item), item);
    assert.ok(mine.guest.includes(`href="http://${mine.slug}.${BASE}/"`));
    assert.ok(mine.guest.includes("「小巷咖啡」"));
    assert.ok(mine.guest.includes(TRIAL));
  });

  it("Cookie 的值不對：只看得到網址", async () => {
    const name = `__Host-claim-${mine.slug}`;
    const real = secret(mine);
    const flipped = (real[0] === "0" ? "1" : "0") + real.slice(1);
    for (const cookie of [
      `${name}=${"0".repeat(64)}`,
      `${name}=${flipped}`,
      `${name}=${secret(other)}`,
      `${name}=${real.toUpperCase()}x`,
      `${name}=${real.slice(0, 63)}`,
      `${name}=${real}0`,
      `${name}="${real}"`,
      `${name}=`,
      `${name}=%`,
      `${name}=' OR 1=1 --`,
      // 名字不對：少了 __Host-、別的網站的名字、只有前綴。
      `claim-${mine.slug}=${real}`,
      `__Host-claim-${other.slug}=${real}`,
      `__Host-claim-=${real}`,
      `__Secure-claim-${mine.slug}=${real}`,
      other.cookie,
    ]) {
      const html = await view(cookie);
      assert.ok(!html.includes(TITLE), cookie);
      assert.deepEqual(missing(html), [], cookie);
      assert.ok(html.includes(`href="http://${mine.slug}.${BASE}/"`), cookie);
    }
  });

  it("別人的 Cookie 只對別人的網站有用", async () => {
    const theirs = (await send(BASE, other.location, { headers: { cookie: other.cookie } })).text;
    assert.deepEqual(missing(theirs), [REMINDER, "作品連結", "合作過的案子"]);
    assert.deepEqual(missing((await send(BASE, other.location, { headers: { cookie: mine.cookie } })).text), []);
  });

  it("客戶的子網域拿不到完成頁，帶著 Cookie 也一樣", async () => {
    const response = await send(`${mine.slug}.${BASE}`, mine.location, { headers: { cookie: mine.cookie } });
    assert.equal(response.status, 404);
    assert.ok(!response.text.includes(TITLE));
  });

  it("什麼都不缺的時候，建立的人也不會看到空的清單", async () => {
    const content = normalize({ name: "店", hero: { headline: ["標題"] }, missing: ["價格"] });
    const page = async (options) => (await donePage({ url: "http://x.sites.test/", simulated: false, ...options })).text();
    assert.deepEqual(missing(await page({ content, owner: true })), ["價格"]);
    assert.ok(!(await page({ content, owner: false })).includes(TITLE));
    // 沒有特別說是建立的人，就當作不是。
    assert.ok(!(await page({ content })).includes(TITLE));
    assert.ok(!(await page({ content: { ...content, missing: [] }, owner: true })).includes(TITLE));
  });
});

// 以下不需要伺服器：直接測讀表單、檢查來源、內容的格式檢查與模擬生成。
describe("readForm()：長度要先講清楚，讀的時候自己再數一次", () => {
  const bytes = (value) => new TextEncoder().encode(value);
  // 假的請求：標頭照給的寫，內容是一塊一塊送來的。長度可以和實際內容不一樣（真的 HTTP 做不到，所以在這裡測）。
  function fake(headers, chunks) {
    const state = { pulled: 0, cancelled: false };
    const body =
      chunks &&
      new ReadableStream(
        {
          pull(controller) {
            if (state.pulled < chunks.length) controller.enqueue(chunks[state.pulled++]);
            else controller.close();
          },
          cancel() {
            state.cancelled = true;
          },
        },
        // 有人讀才給下一塊，才數得出實際讀了幾塊。
        { highWaterMark: 0 },
      );
    return { request: { headers: new Headers(headers), body }, state };
  }
  const form = (length, chunks = [bytes("prompt=a")], type = FORM) => fake({ "content-type": type, ...(length === undefined ? {} : { "content-length": length }) }, chunks).request;

  it("一般表單、長度寫對：讀得到欄位", async () => {
    const data = await readForm(form("8"));
    assert.equal(data.get("prompt"), "a");
    for (const type of [`${FORM}; charset=utf-8`, FORM.toUpperCase(), `${FORM};x=1`]) assert.equal((await readForm(form("8", undefined, type))).get("prompt"), "a", type);
    // 一個中文字被切在兩塊中間，接起來還是對的。
    const raw = bytes("prompt=咖啡&contact=0912");
    const split = await readForm(form(String(raw.length), [raw.slice(0, 8), raw.slice(8, 12), raw.slice(12)]));
    assert.deepEqual([split.get("prompt"), split.get("contact")], ["咖啡", "0912"]);
    // 沒有內容：當成空的表單。
    assert.equal([...(await readForm(form("0", null)))].length, 0);
  });

  it("不是一般表單：不收", async () => {
    for (const type of [undefined, "", "application/json", "multipart/form-data; boundary=x", "text/plain", `${FORM}x`, `x${FORM}`, `text/plain, ${FORM}`]) {
      const request = fake({ ...(type === undefined ? {} : { "content-type": type }), "content-length": "8" }, [bytes("prompt=a")]).request;
      assert.equal(await readForm(request), null, String(type));
    }
  });

  it("沒有 Content-Length、不是整數、超過上限：不收，而且不去讀內容", async () => {
    for (const length of [undefined, "", "abc", "1.5", "-1", "+8", "1e3", "0x8", "8 8", "8,8", String(BODY_MAX + 1), "9999999999", "99999999999999999999"]) {
      const { request, state } = fake({ "content-type": FORM, ...(length === undefined ? {} : { "content-length": length }) }, [bytes("prompt=a")]);
      assert.equal(await readForm(request), null, String(length));
      assert.equal(state.pulled, 0, String(length));
    }
    assert.notEqual(await readForm(form(String(BODY_MAX), [new Uint8Array(BODY_MAX).fill(97)])), null);
  });

  it("長度寫得小、實際內容卻超過上限：讀到超過就中斷，不會整份收進來", async () => {
    const chunk = new Uint8Array(1024).fill(97);
    const { request, state } = fake({ "content-type": FORM, "content-length": "8" }, Array.from({ length: 1000 }, () => chunk));
    assert.equal(await readForm(request), null);
    assert.equal(state.cancelled, true);
    assert.ok(state.pulled <= BODY_MAX / 1024 + 3, `讀了 ${state.pulled} 塊`);
    // 剛好到上限可以，多一個位元組就不行。
    const edge = (extra) => fake({ "content-type": FORM, "content-length": "8" }, [new Uint8Array(BODY_MAX).fill(97), ...(extra ? [new Uint8Array(extra)] : [])]).request;
    assert.notEqual(await readForm(edge(0)), null);
    assert.equal(await readForm(edge(1)), null);
  });
});

describe("sameOrigin()：表單只接受從後台自己送出", () => {
  const check = (headers) => sameOrigin({ headers: new Headers(headers) }, HOME);

  it("可以：Sec-Fetch-Site 是 same-origin（Origin 沒有或完全一樣），或沒有 Sec-Fetch-Site 但 Origin 完全一樣", () => {
    for (const headers of [{ "sec-fetch-site": "same-origin" }, { "sec-fetch-site": "same-origin", origin: HOME }, { origin: HOME }]) {
      assert.equal(check(headers), true, JSON.stringify(headers));
    }
  });

  it("不行：兩個都沒有、Origin: null、none、same-site、cross-site，以及任何對不上的 Origin", () => {
    const origins = ["null", "", "http://evil.test", `http://a.${BASE}`, `https://${BASE}`, `${HOME}/`, `${HOME}:80`, `${HOME}:8787`, HOME.toUpperCase(), `${HOME}x`, `${HOME}.evil.test`, `http://evil.test/${HOME}`, `${HOME}, ${HOME}`];
    for (const headers of [
      {},
      ...origins.map((origin) => ({ origin })),
      ...origins.map((origin) => ({ origin, "sec-fetch-site": "same-origin" })),
      ...["none", "same-site", "cross-site", "", "Same-Origin", "same-originx", "same-origin, same-origin"].flatMap((from) => [
        { "sec-fetch-site": from },
        { "sec-fetch-site": from, origin: HOME },
        { "sec-fetch-site": from, origin: "null" },
      ]),
    ]) {
      assert.equal(check(headers), false, JSON.stringify(headers));
    }
  });

  it("後台的網址不一樣，答案就不一樣", () => {
    const request = { headers: new Headers({ origin: HOME, "sec-fetch-site": "same-origin" }) };
    assert.equal(sameOrigin(request, HOME), true);
    assert.equal(sameOrigin(request, `https://${BASE}`), false);
    assert.equal(sameOrigin(request, "http://other.test"), false);
  });
});

// ---------- 照片：三個部分接在一起（示意照片的版面、客戶上傳、生成時的預設照片） ----------

// 直接讀寫本機的 D1，用來放進「不應該存在的內容」，確認讀出來時還是會被擋下來。
function query(sql) {
  const run = spawnSync(wrangler, ["d1", "execute", "zerotolive-hosting", "--local", "--persist-to", data, "--json", "--command", sql], { cwd: root, env, encoding: "utf8", maxBuffer: 1 << 26 });
  assert.equal(run.status, 0, run.stderr + run.stdout);
  return JSON.parse(run.stdout.slice(run.stdout.indexOf("[")))[0].results;
}
const quote = (value) => `'${value.replace(/'/g, "''")}'`;
// 目前公開的那一版，資料庫裡存的原樣。
const stored = (slug) =>
  JSON.parse(query(`SELECT v.content FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version WHERE s.slug = ${quote(slug)}`)[0].content);
// 不經過 normalize()，直接把內容寫成新的一版並公開。
function force(slug, content) {
  query(
    `INSERT INTO site_versions (slug, version, content, created_at) SELECT ${quote(slug)}, MAX(version) + 1, ${quote(JSON.stringify(content))}, ${Date.now()} FROM site_versions WHERE slug = ${quote(slug)}; ` +
      `UPDATE sites SET live_version = (SELECT MAX(version) FROM site_versions WHERE slug = ${quote(slug)}) WHERE slug = ${quote(slug)}`,
  );
}

// 用 Python 的 PIL 做一張真的 JPEG：EXIF 裡有 GPS 經緯度、相機廠牌，另外有一段註解。需要 python3 與 Pillow。
const GPS_MARK = "ZTL-INTEGRATION-GPS-25.0330N";
const MAKE_MARK = "ZTL-INTEGRATION-CAMERA";
const COMMENT_MARK = "ZTL-INTEGRATION-COMMENT";
const MAKE_PHOTO = String.raw`
import sys
from PIL import Image
image = Image.new("RGB", (640, 480))
pixels = image.load()
for y in range(480):
    for x in range(640):
        pixels[x, y] = (x * 255 // 640, y * 255 // 480, (x * 5 + y * 3 + int(sys.argv[2])) % 256)
exif = Image.Exif()
exif[0x010F] = "${MAKE_MARK}"
gps = exif.get_ifd(0x8825)
gps[1] = "N"
gps[2] = (25.0, 1.0, 58.8)
gps[3] = "E"
gps[4] = (121.0, 33.0, 55.4)
gps[27] = b"ASCII\0\0\0${GPS_MARK}"
image.save(sys.argv[1], "JPEG", quality=85, exif=exif, comment=b"${COMMENT_MARK}")
check = Image.open(sys.argv[1])
assert check.getexif().get_ifd(0x8825)[2] == (25.0, 1.0, 58.8)
`.replaceAll("${MAKE_MARK}", MAKE_MARK).replaceAll("${GPS_MARK}", GPS_MARK).replaceAll("${COMMENT_MARK}", COMMENT_MARK);
// 檢查拿回來的照片：PIL 打得開、尺寸沒變、讀不到 GPS 與其他 EXIF。
const CHECK_PHOTO = String.raw`
import json, sys
from PIL import Image
image = Image.open(sys.argv[1])
image.load()
exif = image.getexif()
print(json.dumps({"format": image.format, "size": image.size, "gps": len(exif.get_ifd(0x8825)), "exif": len(exif), "info": sorted(k for k in image.info if k not in ("jfif", "jfif_version", "jfif_unit", "jfif_density", "dpi"))}))
`;
function python(folder, source, ...args) {
  const file = join(folder, `tool-${randomBytes(4).toString("hex")}.py`);
  writeFileSync(file, source);
  const run = spawnSync("python3", ["-I", file, ...args], { encoding: "utf8" });
  assert.equal(run.status, 0, `需要 python3 與 Pillow 才能產生測試用的照片：${run.stderr || run.error}`);
  return run.stdout;
}
const has = (bytes, mark) => Buffer.from(bytes).includes(Buffer.from(mark));

// 從完成頁的表單上傳一張照片（multipart/form-data），帶著來源標頭與認領 Cookie。
function upload(site, slot, bytes, { cookie = site.cookie, from = SAME } = {}) {
  const boundary = `----test${randomBytes(12).toString("hex")}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="slot"\r\n\r\n${slot}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="IMG_0001.JPG"\r\nContent-Type: image/jpeg\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return send(BASE, `/done/${site.slug}/photo`, {
    method: "POST",
    headers: { "content-type": `multipart/form-data; boundary=${boundary}`, "content-length": String(body.length), ...(cookie ? { cookie } : {}), ...from },
    body,
  });
}
// 從完成頁按「拿掉」（一般的表單）。was：按下去時那個位置的照片代號。
function remove(site, slot, { was, cookie = site.cookie, from = SAME, query = "" } = {}) {
  const body = new URLSearchParams({ slot, ...(was === undefined ? {} : { was }) }).toString();
  return send(BASE, `/done/${site.slug}/photo/remove${query}`, {
    method: "POST",
    headers: { "content-type": FORM, "content-length": String(Buffer.byteLength(body)), ...(cookie ? { cookie } : {}), ...from },
    body,
  });
}
// 這個網站在資料庫裡留著的照片代號。
const rows = (slug) => query(`SELECT id FROM photos WHERE slug = ${quote(slug)} ORDER BY id`).map((row) => row.id);
const visit = async (site) => {
  const response = await send(`${site.slug}.${BASE}`);
  assert.equal(response.status, 200);
  cleanSite(response.text);
  return response.text;
};
const HEX = /^[0-9a-f]{32}$/;
const idOf = (ref) => /^upload:([0-9a-f]{32})$/.exec(ref)?.[1];

describe("照片：生成 → 上傳 → 客戶的網站", () => {
  let folder;
  // 四張內容不同的照片，各放一個位置。
  let files;
  before(() => {
    folder = mkdtempSync(join(tmpdir(), "hosting-photo-"));
    files = Object.fromEntries(
      ["hero", "story", "gallery", "item"].map((name, index) => {
        const path = join(folder, `${name}.jpg`);
        python(folder, MAKE_PHOTO, path, String(index * 40));
        return [name, readFileSync(path)];
      }),
    );
  });
  after(() => rmSync(folder, { recursive: true, force: true }));

  it("測試用的照片真的帶著 GPS、廠牌與註解", () => {
    for (const bytes of Object.values(files)) {
      for (const mark of [GPS_MARK, MAKE_MARK, COMMENT_MARK, "Exif"]) assert.ok(has(bytes, mark), mark);
    }
    assert.equal(new Set(Object.values(files).map((bytes) => bytes.toString("base64"))).size, 4);
  });

  it("餐飲：生成時是示意照片；上傳封面後換成自己的照片，沒有「示意圖」標籤，其他位置不變", async () => {
    const site = await create({ prompt: PROMPTS.food });
    assert.deepEqual(stored(site.slug).photos, { hero: "stock:food-1", story: "stock:food-2", gallery: [] });
    assert.deepEqual(srcs(part(site.site, "hero")), ["/_z/stock/food-1.jpg"]);
    assert.ok(part(site.site, "hero").includes(STOCK_TAG));

    const response = await upload(site, "hero", files.hero);
    assert.equal(response.status, 303, response.text);
    assert.equal(response.headers.location, `/done/${site.slug}`);
    const id = idOf(stored(site.slug).photos.hero);
    assert.match(id, HEX);
    const html = await visit(site);
    // 第一個畫面：只有上傳的那一張，示意照片與標籤都不見了。
    const hero = part(html, "hero");
    assert.deepEqual(srcs(hero), [`/_z/photo/${id}`]);
    assert.match(hero, new RegExp(`<figure class="photo[a-z -]*"><img src="/_z/photo/${id}" alt="小巷咖啡的照片" width="\\d+" height="\\d+" fetchpriority="high" decoding="async"></figure>`));
    assert.doesNotMatch(hero, /示意圖|stock/);
    assert.ok(!html.includes("/_z/stock/food-1.jpg"));
    // 故事旁邊還是示意照片，標籤還在；整頁剩一個標籤。
    assert.deepEqual(srcs(part(html, "story")), ["/_z/stock/food-2.jpg"]);
    assert.ok(part(html, "story").includes(STOCK_TAG));
    assert.equal(count(html, "示意圖"), 1);
    // 完成頁告訴建立者封面已經有照片。
    const done = (await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } })).text;
    assert.ok(done.includes('<option value="hero">封面照片（已經有照片，會換成新的）</option>'));
    assert.ok(done.includes('<option value="story">關於區塊的照片</option>'));
  });

  it("每一種位置各放一張：照片出現在對的區塊，整頁沒有任何「示意圖」；拿回來的照片沒有 GPS", async () => {
    const site = await create({ prompt: PROMPTS.food, contact: "0912-345-678" });
    for (const [slot, name] of [["hero", "hero"], ["story", "story"], ["gallery", "gallery"], ["item-1", "item"]]) {
      const response = await upload(site, slot, files[name]);
      assert.equal(response.status, 303, `${slot}: ${response.text}`);
    }
    const content = stored(site.slug);
    const ids = { hero: idOf(content.photos.hero), story: idOf(content.photos.story), gallery: idOf(content.photos.gallery[0]), item: idOf(content.items.list[1].photo) };
    for (const id of Object.values(ids)) assert.match(id, HEX);
    assert.equal(new Set(Object.values(ids)).size, 4);
    assert.deepEqual([content.photos.gallery.length, content.items.list[0].photo, content.items.list[2].photo], [1, "", ""]);

    const html = await visit(site);
    assert.deepEqual(srcs(part(html, "hero")), [`/_z/photo/${ids.hero}`]);
    assert.deepEqual(srcs(part(html, "story")), [`/_z/photo/${ids.story}`]);
    assert.deepEqual(srcs(part(html, "gallery")), [`/_z/photo/${ids.gallery}`]);
    assert.deepEqual(srcs(part(html, "items")), [`/_z/photo/${ids.item}`]);
    assert.match(part(html, "gallery"), /<h2 id="gallery"[^>]*>店內照片<\/h2>/);
    // 品項：只有「司康」有照片，另外兩項沒有，也不留空的框。
    assert.match(part(html, "items"), new RegExp(`<figure class="photo[a-z -]*"><img src="/_z/photo/${ids.item}" alt="司康"[^>]*></figure>`));
    assert.equal(count(part(html, "items"), "<figure"), 1);
    assert.equal(count(part(html, "items"), "<h3"), 3);
    // 整頁四張圖都是上傳的，沒有示意照片，也就沒有標籤。
    assert.equal(count(html, "<img "), 4);
    assert.doesNotMatch(html, /示意圖|stock-tag|\/_z\/stock\/| stock"/);
    // 五個區塊都在，順序跟著風格；選單多一個「照片」。
    inOrder(html, content.look, ["features", "items", "gallery", "story", "contact"]);
    assert.ok(html.includes('<a href="#gallery">照片</a>'));
    for (const link of hrefs(html).filter((link) => !link.startsWith("tel:"))) assert.match(link, FIXED);

    // 照片本身：只在這個網站的網域拿得到，是 JPEG，GPS、廠牌、註解都不在了，PIL 打得開。
    for (const [name, id] of Object.entries(ids)) {
      const photo = await send(`${site.slug}.${BASE}`, `/_z/photo/${id}`);
      assert.equal(photo.status, 200, name);
      assert.equal(photo.headers["content-type"], "image/jpeg");
      assert.equal(photo.headers["x-content-type-options"], "nosniff");
      assert.equal(photo.headers["content-security-policy"], "default-src 'none'");
      assert.equal(photo.headers["cross-origin-resource-policy"], "same-origin");
      assert.equal(photo.headers["set-cookie"], undefined);
      assert.deepEqual([...photo.bytes.subarray(0, 3)], [0xff, 0xd8, 0xff]);
      for (const mark of [GPS_MARK, MAKE_MARK, COMMENT_MARK, "Exif", "GPS", "25.0330"]) assert.ok(!has(photo.bytes, mark), `${name} ${mark}`);
      assert.ok(photo.bytes.length < files[name].length);
      const path = join(folder, `served-${name}.jpg`);
      writeFileSync(path, photo.bytes);
      assert.deepEqual(JSON.parse(python(folder, CHECK_PHOTO, path)), { format: "JPEG", size: [640, 480], gps: 0, exif: 0, info: [] });
      // 後台的網域與別的網站都拿不到。
      assert.equal((await send(BASE, `/_z/photo/${id}`)).status, 404);
    }
    const other = await create({ prompt: PROMPTS.service });
    assert.equal((await send(`${other.slug}.${BASE}`, `/_z/photo/${ids.hero}`)).status, 404);
    // 把別的網站的照片代號寫進自己的內容：網頁上有那個網址，但在自己的網域拿不到那張照片。
    force(other.slug, { ...stored(other.slug), photos: { hero: `upload:${ids.hero}`, story: "", gallery: [] } });
    assert.deepEqual(srcs(part(await visit(other), "hero")), [`/_z/photo/${ids.hero}`]);
    assert.equal((await send(`${other.slug}.${BASE}`, `/_z/photo/${ids.hero}`)).status, 404);
  });

  it("服務業：封面換成自己的照片後，服務項目清單還在照片下面；品項的照片是橫的一張", async () => {
    const site = await create({ prompt: PROMPTS.service });
    assert.equal((await upload(site, "hero", files.hero)).status, 303);
    assert.equal((await upload(site, "item-0", files.item)).status, 303);
    const content = stored(site.slug);
    const html = await visit(site);
    const hero = part(html, "hero");
    assert.deepEqual(srcs(hero), [`/_z/photo/${idOf(content.photos.hero)}`]);
    assert.deepEqual(srcs(part(html, "items")), [`/_z/photo/${idOf(content.items.list[0].photo)}`]);
    assert.equal(count(part(html, "items"), "<figure"), 1);
    // 只剩故事旁邊那一張示意照片。
    assert.deepEqual(srcs(part(html, "story")), ["/_z/stock/service-2.jpg"]);
    assert.equal(count(html, "示意圖"), 1);
  });

  it("個人作品：生成時沒有任何照片；上傳的作品放在最前面的「作品」區塊，沒有標籤", async () => {
    const site = await create({ prompt: PROMPTS.portfolio });
    assert.deepEqual(stored(site.slug).photos, { hero: "", story: "", gallery: [] });
    assert.doesNotMatch(site.site, /<img|<figure|示意圖/);
    assert.equal((await upload(site, "gallery", files.gallery)).status, 303);
    assert.equal((await upload(site, "gallery", files.item)).status, 303);
    const gallery = stored(site.slug).photos.gallery.map(idOf);
    const html = await visit(site);
    assert.deepEqual(srcs(part(html, "gallery")), gallery.map((id) => `/_z/photo/${id}`));
    assert.match(part(html, "gallery"), /<h2 id="gallery"[^>]*>作品<\/h2>/);
    assert.equal(count(part(html, "gallery"), '<figure class="photo'), 2);
    // 作品排在哪裡跟著這個樣子的順序。
    inOrder(html, stored(site.slug).look, ["gallery", "items"]);
    // 第一顆按鈕帶去作品。
    assert.match(part(html, "hero"), /<a class="[a-z -]+" href="#gallery">看作品/);
    assert.doesNotMatch(html, /示意圖|\/_z\/stock\//);
  });

  it("個人作品就算內容被硬塞示意照片，也不會顯示；餐飲的品項與相簿也不放示意照片", async () => {
    const site = await create({ prompt: PROMPTS.portfolio });
    const content = stored(site.slug);
    const every = Object.keys(STOCK).map((id) => `stock:${id}`);
    assert.ok(every.length >= 4);
    for (const ref of every) {
      force(site.slug, {
        ...content,
        photos: { hero: ref, story: ref, gallery: every },
        items: { ...content.items, list: content.items.list.map((item) => ({ ...item, photo: ref })) },
      });
      const html = await visit(site);
      assert.doesNotMatch(html, /<img|<figure|示意圖|\/_z\/stock\/|has-photo/, ref);
      assert.ok(!section(html, "gallery"));
    }
    // 直接呼叫 normalize() 與畫面也一樣。
    const forced = normalize({ ...content, photos: { hero: every[0], story: every[0], gallery: every } });
    assert.deepEqual(forced.photos, { hero: "", story: "", gallery: [] });
    assert.doesNotMatch(await sitePage(forced, HOME).text(), /<img|示意圖/);

    // 餐飲：示意照片只能放在封面與故事，而且只能是餐飲用的那幾張。
    const food = await create({ prompt: PROMPTS.food });
    const base = stored(food.slug);
    const wrong = every.find((ref) => !STOCK[ref.slice(6)].templates.includes("food"));
    assert.ok(wrong);
    force(food.slug, {
      ...base,
      photos: { hero: wrong, story: wrong, gallery: every },
      items: { ...base.items, list: base.items.list.map((item) => ({ ...item, photo: "stock:food-1" })) },
    });
    const html = await visit(food);
    assert.doesNotMatch(html, /<img|示意圖|\/_z\/stock\//);
    // 沒有照片時版面照樣完整：三個品項都在，沒有空的相框。
    assert.equal(count(part(html, "items"), "<h3"), 3);
    assert.doesNotMatch(html, /<figure/);
  });

  it("內容裡的照片被寫成網址或亂七八糟的字：一個都不會變成 src", async () => {
    const site = await create({ prompt: PROMPTS.food });
    const content = stored(site.slug);
    const real = "0123456789abcdef0123456789abcdef";
    // 「回上一層」拆開寫，scripts/check-boundaries.mjs 才不會把測試資料當成引用上層資料夾。
    const up = `${".".repeat(2)}/`;
    const HOSTILE = [
      "https://evil.test/x.jpg",
      "http://evil.test/x.jpg",
      "//evil.test/x.jpg",
      "/_z/photo/" + real,
      "/_z/stock/food-1.jpg",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "blob:https://evil.test/1",
      `stock:${up}x`,
      `stock:${up}${up}wrangler`,
      `stock:food-1/${up}x`,
      "stock:food-1.jpg",
      "stock:FOOD-1",
      "stock: food-1",
      "stock:food-1 ",
      "stock:",
      "stock:nope",
      "stock:__proto__",
      "stock:constructor",
      "stock:toString",
      "stock:hasOwnProperty",
      "upload:",
      "upload:abc",
      `upload:${real.slice(1)}`,
      `upload:${real}0`,
      `upload:${real.toUpperCase()}`,
      `upload:${"g".repeat(32)}`,
      `upload:${real}" onerror="alert(1)`,
      `upload:${real}\n`,
      ` upload:${real}`,
      `upload:${real.slice(0, 30)}/.`,
      `upload:${up}${real.slice(0, 29)}`,
      `UPLOAD:${real}`,
      `"><img src=x onerror=alert(1)>`,
      "<script>alert(1)</script>",
      real,
      "",
      " ",
    ];
    const odd = [null, 0, 1, true, [], [`upload:${real}`], { src: "https://evil.test/x.jpg" }, { toString: "x" }];
    const all = [...HOSTILE, ...odd];
    const extra = { image: "https://evil.test/x.jpg", src: "https://evil.test/x.jpg", url: "https://evil.test/x.jpg" };
    // 畫面自己也再擋一次：就算內容沒有經過 normalize()，對不上的一樣當作沒有照片。每一種寫法放滿所有位置。
    for (const ref of all) {
      const raw = structuredClone(normalize(content));
      raw.photos = { hero: ref, story: ref, gallery: [ref, ref] };
      for (const item of raw.items.list) item.photo = ref;
      const direct = await sitePage(raw, HOME).text();
      assert.deepEqual(srcs(direct), [], JSON.stringify(ref));
      assert.doesNotMatch(direct, /<img|<figure|evil\.test|onerror|has-photo/, JSON.stringify(ref));
      assert.deepEqual(normalize({ ...content, photos: { hero: ref, story: ref, gallery: [ref, ref] } }).photos, { hero: "", story: "", gallery: [] }, JSON.stringify(ref));
    }
    // 存進資料庫、再從客戶的網域讀出來。一次放 11 種（封面、故事、相簿 6 格、3 個品項），輪到每一種都放過每一類位置。
    for (let start = 0; start < all.length; start += 3) {
      const at = (offset) => all[(start + offset) % all.length];
      const label = `從第 ${start} 個開始`;
      force(site.slug, {
        ...content,
        ...extra,
        photos: { hero: at(0), story: at(1), gallery: [at(2), at(3), at(4), at(5), at(6), at(7)], ...extra },
        items: { ...content.items, list: content.items.list.map((item, index) => ({ ...item, photo: at(8 + index), ...extra })) },
        hero: { ...content.hero, photo: "https://evil.test/x.jpg", ...extra },
        story: { ...content.story, photo: "https://evil.test/x.jpg", ...extra },
      });
      const html = await visit(site);
      assert.deepEqual(srcs(html), [], label);
      assert.doesNotMatch(html, /<img|<figure|evil\.test|onerror|示意圖|has-photo/, label);
    }
    // 一整批混在相簿裡：只有寫對的那一個留下來，其他都不見。
    force(site.slug, { ...content, photos: { hero: HOSTILE[0], story: HOSTILE[9], gallery: [...HOSTILE.slice(0, 4), `upload:${real}`, ...HOSTILE.slice(4)] } });
    assert.deepEqual(srcs(await visit(site)), [`/_z/photo/${real}`]);
    // 那個代號不是這個網站的照片，所以網址是找不到。
    assert.equal((await send(`${site.slug}.${BASE}`, `/_z/photo/${real}`)).status, 404);
    // 相簿最多 GALLERY_MAX 張，多的不放。
    const many = Array.from({ length: 20 }, (_, index) => `upload:${index.toString(16).padStart(2, "0").repeat(16)}`);
    force(site.slug, { ...content, photos: { gallery: many } });
    assert.equal(srcs(await visit(site)).length, GALLERY_MAX);
  });

  it("換掉封面：舊的那一張馬上拿不到（404），檔案留給「回到上一版」、下一次發布才刪；新的那一張拿得到，瀏覽器最多留一天", async () => {
    const site = await create({ prompt: PROMPTS.food });
    assert.equal((await upload(site, "hero", files.hero)).status, 303);
    const old = idOf(stored(site.slug).photos.hero);
    const before = await send(`${site.slug}.${BASE}`, `/_z/photo/${old}`);
    assert.equal(before.status, 200);
    assert.equal(before.headers["cache-control"], "public, max-age=86400");
    assert.deepEqual(rows(site.slug), [old]);

    assert.equal((await upload(site, "hero", files.story)).status, 303);
    const now = idOf(stored(site.slug).photos.hero);
    assert.match(now, HEX);
    assert.notEqual(now, old);
    // 舊的：網站上沒有、網址找不到。檔案還留著（上一版用得到），下一次發布才刪。
    const html = await visit(site);
    assert.deepEqual(srcs(part(html, "hero")), [`/_z/photo/${now}`]);
    assert.ok(!html.includes(old));
    const gone = await send(`${site.slug}.${BASE}`, `/_z/photo/${old}`);
    assert.equal(gone.status, 404);
    assert.doesNotMatch(gone.headers["content-type"], /^image\//);
    assert.deepEqual(rows(site.slug), [now, old].sort());
    // 新的：拿得到，是第二張的內容（去掉附加資料後），標頭一樣固定。
    const photo = await send(`${site.slug}.${BASE}`, `/_z/photo/${now}`);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers["content-type"], "image/jpeg");
    assert.equal(photo.headers["cache-control"], "public, max-age=86400");
    assert.doesNotMatch(photo.headers["cache-control"], /immutable|s-maxage/);
    assert.equal(photo.headers["x-content-type-options"], "nosniff");
    assert.equal(photo.headers["content-security-policy"], "default-src 'none'");
    assert.equal(photo.headers["cross-origin-resource-policy"], "same-origin");
    assert.ok(!has(photo.bytes, GPS_MARK));
    assert.ok(!photo.bytes.equals(before.bytes));
    // 留著的都算張數：完成頁老實說留著兩張。
    const done = (await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } })).text;
    assert.match(done, /這個網站還可以再放 10 張/);
    assert.match(done, /現在留著 2 張/);
    // 再發布一次（放一張別的），最早那一張就不在「上一版」裡了，檔案跟著刪除。
    assert.equal((await upload(site, "story", files.gallery)).status, 303);
    assert.ok(!rows(site.slug).includes(old));
    assert.equal(rows(site.slug).length, 2);
    assert.match((await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } })).text, /現在留著 2 張/);
  });

  it("拿掉上傳的照片：網站上沒有了、網址找不到；拿掉示意照片：之後再上傳別的位置也不會自己放回來", async () => {
    const site = await create({ prompt: PROMPTS.food });
    assert.equal((await upload(site, "gallery", files.gallery)).status, 303);
    assert.equal((await upload(site, "item-1", files.item)).status, 303);
    const first = stored(site.slug);
    const gallery = idOf(first.photos.gallery[0]);
    const item = idOf(first.items.list[1].photo);
    assert.deepEqual(first.photos, { hero: "stock:food-1", story: "stock:food-2", gallery: [`upload:${gallery}`] });
    assert.ok(section(await visit(site), "gallery"));

    // 完成頁列出四張，各有一顆「拿掉」，也說明存檔前會移除哪些資訊。
    const done = ownerDone((await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } })).text);
    assert.equal(count(done, `action="/done/${site.slug}/photo/remove"`), 4);
    assert.equal(count(done, '<button type="submit">拿掉</button>'), 4);
    for (const [slot, ref] of [["hero", "stock:food-1"], ["story", "stock:food-2"], ["gallery-0", `upload:${gallery}`], ["item-1", `upload:${item}`]]) {
      assert.ok(done.includes(`<input type="hidden" name="slot" value="${slot}"><input type="hidden" name="was" value="${ref}">`), slot);
    }
    assert.ok(done.includes("存檔前會移除拍攝地點、裝置等隱藏資訊"));

    // 拿掉相簿那一張（上傳的）。
    const response = await remove(site, "gallery-0", { was: `upload:${gallery}` });
    assert.equal(response.status, 303, response.text);
    assert.equal(response.headers.location, `/done/${site.slug}`);
    let html = await visit(site);
    assert.ok(!section(html, "gallery"));
    assert.ok(!html.includes(gallery));
    assert.equal((await send(`${site.slug}.${BASE}`, `/_z/photo/${gallery}`)).status, 404);
    // 檔案先留著（上一版用得到），下一次發布才刪。
    assert.deepEqual(rows(site.slug), [gallery, item].sort());
    // 沒動到的那一張還在。
    assert.deepEqual(srcs(part(html, "items")), [`/_z/photo/${item}`]);
    assert.equal((await send(`${site.slug}.${BASE}`, `/_z/photo/${item}`)).status, 200);

    // 拿掉封面的示意照片：第一個畫面沒有照片也沒有空框，故事旁邊那一張不變。
    assert.equal((await remove(site, "hero", { was: "stock:food-1" })).status, 303);
    assert.equal(stored(site.slug).photos.hero, "");
    html = await visit(site);
    assert.deepEqual(srcs(part(html, "hero")), []);
    assert.doesNotMatch(part(html, "hero"), /<img|<figure|示意圖|has-photo/);
    assert.deepEqual(srcs(part(html, "story")), ["/_z/stock/food-2.jpg"]);
    assert.equal(count(html, "示意圖"), 1);
    // 示意照片的檔案是共用的，當然還在。
    assert.equal((await send(`${site.slug}.${BASE}`, "/_z/stock/food-1.jpg")).status, 200);

    // 之後再上傳、再拿掉別的位置，封面都不會自己放回示意照片。
    assert.equal((await upload(site, "gallery", files.hero)).status, 303);
    assert.equal(stored(site.slug).photos.hero, "");
    assert.equal((await remove(site, "item-1")).status, 303);
    const last = stored(site.slug);
    assert.equal(last.photos.hero, "");
    assert.equal(last.photos.story, "stock:food-2");
    assert.equal(last.items.list[1].photo, "");
    html = await visit(site);
    assert.deepEqual(srcs(part(html, "hero")), []);
    assert.ok(!html.includes("/_z/stock/food-1.jpg"));
    // 剛拿掉的那一張還留著（上一版用得到），更早拿掉的已經刪了。
    assert.deepEqual(rows(site.slug), [idOf(last.photos.gallery[0]), item].sort());
    assert.ok(!rows(site.slug).includes(gallery));
    const after = (await send(BASE, `/done/${site.slug}`, { headers: { cookie: site.cookie } })).text;
    assert.equal(count(after, '<button type="submit">拿掉</button>'), 2);
    assert.ok(!after.includes('name="slot" value="hero"'));

    // 已經拿掉的再拿一次、代號對不上（舊的分頁）：400，網站不變。
    for (const [slot, was] of [["hero", undefined], ["hero", "stock:food-1"], ["story", "stock:food-1"], ["gallery-0", `upload:${gallery}`], ["gallery-5", undefined], ["nope", undefined]]) {
      const stale = await remove(site, slot, { was });
      assert.equal(stale.status, 400, `${slot} ${was}`);
      assert.ok(stale.text.includes("找不到要拿掉的照片"), slot);
    }
    assert.deepEqual(stored(site.slug), last);
  });

  it("不是建立者、不是從後台送出：照片拿不掉，網站不變", async () => {
    const site = await create({ prompt: PROMPTS.food });
    const other = await create({ prompt: PROMPTS.service });
    assert.equal((await upload(site, "gallery", files.gallery)).status, 303);
    const before = stored(site.slug);
    const id = idOf(before.photos.gallery[0]);
    const versions = () => query(`SELECT COUNT(*) AS n FROM site_versions WHERE slug = ${quote(site.slug)}`)[0].n;
    const count0 = versions();
    // 沒有 Cookie、別人的 Cookie、值不對的 Cookie：403，而且看不到表單。
    for (const cookie of ["", other.cookie, `__Host-claim-${site.slug}=${"0".repeat(64)}`]) {
      for (const slot of ["hero", "gallery-0"]) {
        const response = await remove(site, slot, { cookie });
        assert.equal(response.status, 403, `${slot} ${cookie}`);
        assert.doesNotMatch(response.text, /<script|<form|拿掉|photo\/remove/);
      }
    }
    // 別的來源（客戶的子網域、別的網站、沒有標頭、Origin: null）：403，不讀內容。
    for (const from of [
      { origin: `http://${other.slug}.${BASE}`, "sec-fetch-site": "same-site" },
      { origin: `http://${site.slug}.${BASE}`, "sec-fetch-site": "same-site" },
      { origin: "http://evil.test", "sec-fetch-site": "cross-site" },
      { origin: "http://evil.test" },
      { origin: "null" },
      { "sec-fetch-site": "none" },
      {},
    ]) {
      const response = await remove(site, "gallery-0", { from });
      assert.equal(response.status, 403, JSON.stringify(from));
      assert.equal(response.text, "", JSON.stringify(from));
    }
    // 自己的 Cookie 拿不掉別人的照片。
    assert.equal((await remove(other, "hero", { cookie: site.cookie })).status, 403);
    assert.deepEqual(stored(other.slug).photos, { hero: "stock:service-1", story: "stock:service-2", gallery: [] });

    assert.deepEqual(stored(site.slug), before);
    assert.equal(versions(), count0);
    assert.deepEqual(rows(site.slug), [id]);
    assert.equal((await send(`${site.slug}.${BASE}`, `/_z/photo/${id}`)).status, 200);
    const html = await visit(site);
    assert.deepEqual(srcs(part(html, "hero")), ["/_z/stock/food-1.jpg"]);
    assert.deepEqual(srcs(part(html, "gallery")), [`/_z/photo/${id}`]);
  });

  it("不是建立者、不是從後台送出：照片不收，網站不變", async () => {
    const site = await create({ prompt: PROMPTS.food });
    const other = await create({ prompt: PROMPTS.service });
    const before = stored(site.slug);
    assert.equal((await upload(site, "hero", files.hero, { cookie: "" })).status, 403);
    assert.equal((await upload(site, "hero", files.hero, { cookie: other.cookie })).status, 403);
    assert.equal((await upload(site, "hero", files.hero, { from: { origin: `http://${other.slug}.${BASE}`, "sec-fetch-site": "same-site" } })).status, 403);
    assert.equal((await upload(site, "hero", files.hero, { from: {} })).status, 403);
    // 客戶的網域沒有上傳的網址。
    const boundary = "x";
    const direct = await send(`${site.slug}.${BASE}`, `/done/${site.slug}/photo`, { method: "POST", headers: { ...SAME, cookie: site.cookie, "content-type": `multipart/form-data; boundary=${boundary}`, "content-length": "0" } });
    assert.equal(direct.status, 404);
    assert.deepEqual(stored(site.slug), before);
    assert.deepEqual(srcs(part(await visit(site), "hero")), ["/_z/stock/food-1.jpg"]);
  });
});

describe("完成頁標題下面的說明", () => {
  const OWN = "這個網站上的字都是你自己寫的那幾句，我們沒有多寫任何內容。";
  const BUSY = "AI 現在忙不過來，所以網站先只用你自己寫的那幾句，我們沒有多寫任何內容。";
  const note = (html) => /<h1>網站上線了<\/h1>\n<p class="note small">([^<]*)<\/p>/.exec(html)?.[1] ?? "";

  it("三句說明各說各的：範例、只用客戶自己的字、AI 忙不過來", () => {
    assert.deepEqual(NOTES, { sample: TRIAL, own: OWN, busy: BUSY });
    // 只用客戶自己的字的那兩句，不可以說成「範例」。
    for (const text of [OWN, BUSY]) assert.doesNotMatch(text, /範例|試用版/);
    assert.equal(noteFor("sample"), "sample");
    assert.equal(noteFor("fallback"), "own");
    for (const reason of ["invalid", "error", undefined, "nope"]) assert.equal(noteFor("fallback", reason), "own", String(reason));
    for (const reason of ["quota", "busy"]) assert.equal(noteFor("fallback", reason), "busy", reason);
    assert.equal(noteFor("ai"), "");
    assert.equal(noteFor(undefined), "");
    assert.deepEqual(["sample", "own", "busy", "", "nope", "__proto__", "constructor"].map(noteQuery), ["?demo=1", "?demo=own", "?demo=busy", "", "", "", ""]);
    assert.deepEqual(["1", "own", "busy"].map(readNote), ["sample", "own", "busy"]);
    for (const value of [null, undefined, "", "0", "2", "true", "sample", "OWN", "Busy", "own ", "1,own", "__proto__", "constructor", "toString"]) assert.equal(readNote(value), "", String(value));
  });

  it("生成後轉到的網址帶著對的代號：對到範例是 ?demo=1，對不到範例（只用客戶的字）是 ?demo=own", async () => {
    const sample = await create({ prompt: PROMPTS.food });
    assert.equal(sample.location, `/done/${sample.slug}?demo=1`);
    assert.equal(note(sample.done), TRIAL);
    assert.equal(note(sample.guest), TRIAL);
    const own = await create({ prompt: PROMPTS.none });
    assert.equal(own.location, `/done/${own.slug}?demo=own`);
    assert.equal(note(own.done), OWN);
    assert.equal(note(own.guest), OWN);
    assert.doesNotMatch(own.done + own.guest, /試用版|範例/);
  });

  it("?demo=1、?demo=own、?demo=busy 各一句；其他寫法什麼都不顯示，網址上的字也不會被放進頁面", async () => {
    const site = await create({ prompt: PROMPTS.food });
    const open = async (query, cookie) => (await send(BASE, `/done/${site.slug}${query}`, cookie ? { headers: { cookie } } : {})).text;
    for (const cookie of [site.cookie, ""]) {
      for (const [query, text] of [["?demo=1", TRIAL], ["?demo=own", OWN], ["?demo=busy", BUSY]]) {
        const html = await open(query, cookie);
        assert.equal(note(html), text, query);
        assert.equal(count(html, 'class="note small"'), 1, query);
      }
      for (const query of ["", "?demo=", "?demo=0", "?demo=2", "?demo=true", "?demo=sample", "?demo=OWN", "?demo=Busy", "?demo=own%20", "?demo=__proto__", "?demo=constructor", "?demo[]=1", "?demo=zzmark%3Cb%3E", "?Demo=1", "?other=1", "?demo=nope&demo=1"]) {
        const html = await open(query, cookie);
        assert.equal(note(html), "", query);
        assert.doesNotMatch(html, /class="note|試用版|你自己寫的那幾句|AI 現在忙不過來|zzmark/, query);
      }
    }
    // 重複寫時只看第一個。
    assert.equal(note(await open("?demo=busy&demo=1", site.cookie)), BUSY);
    // 建立者的照片表單把代號帶著走，上傳或拿掉之後回到同一句說明。
    for (const code of ["1", "own", "busy"]) {
      const html = await open(`?demo=${code}`, site.cookie);
      assert.ok(html.includes(`action="/done/${site.slug}/photo?demo=${code}"`), code);
      assert.ok(html.includes(`action="/done/${site.slug}/photo/remove?demo=${code}"`), code);
    }
    assert.ok((await open("?demo=zz", site.cookie)).includes(`action="/done/${site.slug}/photo"`));
    const removed = await remove(site, "story", { query: "?demo=busy" });
    assert.equal(removed.status, 303);
    assert.equal(removed.headers.location, `/done/${site.slug}?demo=busy`);
    assert.equal((await remove(site, "hero", { query: "?demo=zz" })).headers.location, `/done/${site.slug}`);
  });

  it("donePage()：note 只認固定的三個代號；simulated 是舊的寫法，等於範例那一句", async () => {
    const content = normalize({ name: "店", hero: { headline: ["標題"] } });
    const page = async (options) => note(await (await donePage({ url: "http://x.sites.test/", content, ...options })).text());
    assert.deepEqual([await page({ note: "sample" }), await page({ note: "own" }), await page({ note: "busy" })], [TRIAL, OWN, BUSY]);
    for (const value of ["", "1", "nope", "__proto__", "constructor", "toString"]) assert.equal(await page({ note: value }), "", value);
    assert.equal(await page({}), "");
    assert.equal(await page({ simulated: true }), TRIAL);
    assert.equal(await page({ simulated: true, note: "own" }), OWN);
  });
});

// JPEG 開頭到影像資料之前的段落記號（0xE1 是 APP1：EXIF、XMP 都放在那裡）。
function jpegMarkers(bytes) {
  const markers = [];
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    markers.push(marker);
    if (marker === 0xda) break;
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  return markers;
}

describe("內建的示意照片：每一張都是記得住來源的真照片", () => {
  it("清單：kind 是 photo，來源、作者、授權、下載日期都有寫，只給餐飲或服務業用", () => {
    assert.ok(Object.keys(STOCK).length >= 6);
    for (const [id, entry] of Object.entries(STOCK)) {
      assert.match(id, /^[a-z0-9-]{1,40}$/, id);
      assert.equal(entry.kind, "photo", id);
      for (const field of ["source", "author", "license", "downloaded", "alt"]) {
        assert.equal(typeof entry[field], "string", `${id} ${field}`);
        assert.ok(entry[field].trim().length > 0, `${id} ${field}`);
      }
      assert.match(entry.source, /^https:\/\/[a-z0-9.-]+\/\S+$/, id);
      assert.match(entry.downloaded, /^\d{4}-\d{2}-\d{2}$/, id);
      assert.ok(Number.isInteger(entry.width) && Number.isInteger(entry.height) && entry.width > 0 && entry.height > 0, id);
      assert.ok(Array.isArray(entry.templates) && entry.templates.length > 0, id);
      for (const template of entry.templates) assert.ok(template === "food" || template === "service", `${id} ${template}`);
    }
    // 生成時預設會放的四張都在。
    for (const id of ["food-1", "food-2", "service-1", "service-2"]) assert.ok(Object.hasOwn(STOCK, id), id);
    // 來源不重複：同一張照片不會登記兩次。
    assert.equal(new Set(Object.values(STOCK).map((entry) => entry.source)).size, Object.keys(STOCK).length);
  });

  it("檔案：每一張都是 250 KB 以內的 JPEG，沒有 EXIF（APP1）、位置或裝置資訊，後面沒有多的資料", () => {
    for (const id of Object.keys(STOCK)) {
      const path = join(root, "public", "_z", "stock", `${id}.jpg`);
      const size = statSync(path).size;
      assert.ok(size > 0 && size <= 250 * 1024, `${id} ${size}`);
      const bytes = readFileSync(path);
      assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff], id);
      assert.deepEqual([...bytes.subarray(-2)], [0xff, 0xd9], id);
      const markers = jpegMarkers(bytes);
      assert.equal(markers.at(-1), 0xda, id);
      assert.ok(!markers.includes(0xe1), `${id} 有 APP1（EXIF 或 XMP）`);
      // 註解與 Photoshop／IPTC 的段落也沒有。
      assert.ok(!markers.includes(0xfe) && !markers.includes(0xed), id);
      for (const mark of ["Exif\0\0", "http://ns.adobe.com/xap", "<x:xmpmeta", "GPS"]) assert.ok(!bytes.includes(Buffer.from(mark, "latin1")), `${id} ${mark}`);
    }
  });
});

describe("generate()：預設的示意照片", () => {
  it("回傳 content、simulated、source；餐飲與服務業（含對不到範例時）放 <版型>-1 與 <版型>-2，個人作品不放", async () => {
    const EXPECTED = {
      food: ["sample", { hero: "stock:food-1", story: "stock:food-2", gallery: [] }],
      service: ["sample", { hero: "stock:service-1", story: "stock:service-2", gallery: [] }],
      portfolio: ["sample", { hero: "", story: "", gallery: [] }],
      none: ["fallback", { hero: "stock:service-1", story: "stock:service-2", gallery: [] }],
    };
    for (const [key, [source, photos]] of Object.entries(EXPECTED)) {
      const result = await generate({}, { prompt: PROMPTS[key] });
      assert.deepEqual(Object.keys(result), ["content", "simulated", "source"], key);
      assert.equal(result.source, source, key);
      assert.equal(result.simulated, true, key);
      assert.deepEqual(result.content.photos, photos, key);
      for (const item of result.content.items.list) assert.equal(item.photo, "", key);
    }
    // 預設用到的照片都在清單上，而且可以用在那個版型；清單裡沒有任何一張可以用在個人作品。
    for (const id of ["food-1", "food-2", "service-1", "service-2"]) assert.ok(STOCK[id].templates.includes(id.split("-")[0]), id);
    for (const [id, entry] of Object.entries(STOCK)) {
      assert.match(id, /^[a-z0-9-]+$/);
      assert.ok(Array.isArray(entry.templates) && entry.templates.length > 0 && !entry.templates.includes("portfolio"), id);
      for (const template of entry.templates) assert.ok(Object.hasOwn(TEMPLATES, template), id);
    }
  });
});

describe("normalize()：所有內容的唯一關卡", () => {
  const minimal = { name: "店", hero: { headline: ["標題"] } };
  const long = "字".repeat(500);

  it("沒有名稱或主標題就回傳 null", () => {
    assert.equal(normalize({ hero: { headline: ["標題"] } }), null);
    assert.equal(normalize({ name: "店" }), null);
    assert.equal(normalize({ name: "店", hero: { headline: [] } }), null);
    assert.equal(normalize({ name: "店", hero: { headline: ["", "  ", 5] } }), null);
    assert.equal(normalize({ name: " \u200b ", hero: { headline: ["標題"] } }), null);
    assert.notEqual(normalize(minimal), null);
  });

  it("不是物件的東西一律回傳 null，不會出錯", () => {
    for (const value of [undefined, null, "", "字串", 0, 42, true, [], [minimal], () => minimal, Symbol("x")]) {
      assert.equal(normalize(value), null);
    }
  });

  it("版型、樣子、配色、圖示只能從清單裡選", () => {
    assert.deepEqual(Object.keys(TEMPLATES), ["food", "service", "portfolio"]);
    const base = defaultLook("service");
    for (const template of ["", "blog", "FOOD", "constructor", "__proto__", "toString", 1, null, ["blog"], {}]) {
      const content = normalize({ ...minimal, template, style: "night", palette: "washi" });
      assert.deepEqual([content.template, content.look, content.palette], ["service", base.look, base.palette]);
    }
    for (const template of Object.keys(TEMPLATES)) {
      const { look, palette } = defaultLook(template);
      // 樣子的每一軸都只能是清單上、這個版型能用的選項；配色只能是清單上、和這個樣子搭得起來的。
      for (const axis of AXIS_IDS) {
        for (const value of ["", "nope", "VERTICAL", "h-full x", 3, null, ["full"], {}, "constructor", "__proto__"]) {
          const content = normalize({ ...minimal, template, look: { ...look, [axis]: value }, palette });
          assert.deepEqual([content.look, content.palette], [look, palette], `${template} ${axis} ${String(value)}`);
        }
      }
      for (const value of ["", "red", "#ff0000", "p-ink x", 3, null]) {
        assert.deepEqual(normalize({ ...minimal, template, look, palette: value }).palette, palette, `${template} ${String(value)}`);
      }
      for (const name of PALETTE_IDS) {
        const content = normalize({ ...minimal, template, look, palette: name });
        assert.ok(valid(template, content.look, content.palette), name);
        if (valid(template, look, name)) assert.deepEqual([content.look, content.palette], [look, name]);
        assert.deepEqual(normalize(content), content);
      }
      // 加樣子以前存的內容（只有 style）：對應到那個風格的樣子；不認得或別的版型的風格用預設。
      for (const style of ["", "nope", "VERTICAL", "s-night x", 3, null, ["night"], {}, "constructor", "__proto__", ...Object.keys(LEGACY).filter((id) => LEGACY[id].template !== template)]) {
        assert.deepEqual(normalize({ ...minimal, template, style }).look, look, `${template} ${String(style)}`);
      }
    }
    const icons = ["cup", "nope", "<svg onload=alert(1)>", "constructor", "__proto__", "", 7, null, { toString: () => "cup" }];
    const content = normalize({ ...minimal, items: { list: icons.slice(0, 6).map((icon) => ({ name: "品項", icon })) } });
    assert.deepEqual(content.items.list.map((item) => item.icon), ["cup", "", "", "", "", ""]);
    const rest = normalize({ ...minimal, items: { list: icons.slice(6).map((icon) => ({ name: "品項", icon })) } });
    assert.deepEqual(rest.items.list.map((item) => item.icon), ["", "", ""]);
    for (const icon of ICONS) assert.equal(normalize({ ...minimal, items: { list: [{ name: "品項", icon }] } }).items.list[0].icon, icon);
  });

  it("版型、配色、圖示一定要是字串：陣列或物件轉成字串後對得上也不算", () => {
    const named = (name) => [[name], [[name]], { toString: () => name }, { valueOf: () => name, toString: () => name }, new String(name)];
    for (const template of [...named("food"), ...named("portfolio")]) {
      const content = normalize({ ...minimal, template, palette: "aizome" });
      assert.deepEqual([content.template, content.palette], ["service", defaultLook("service").palette]);
    }
    for (const palette of named("aizome")) assert.equal(normalize({ ...minimal, template: "food", palette }).palette, defaultLook("food").palette);
    for (const palette of named("blueprint")) assert.equal(normalize({ ...minimal, palette }).palette, defaultLook("service").palette);
    for (const style of named("night")) assert.deepEqual(normalize({ ...minimal, template: "food", style }).look, defaultLook("food").look);
    for (const hero of named("full")) assert.deepEqual(normalize({ ...minimal, template: "food", look: { ...defaultLook("food").look, hero } }).look, defaultLook("food").look);
    for (const look of named("full")) assert.deepEqual(normalize({ ...minimal, template: "food", look }).look, defaultLook("food").look);
    const content = normalize({ ...minimal, items: { list: named("cup").map((icon) => ({ name: "品項", icon })) } });
    assert.deepEqual(content.items.list.map((item) => item.icon), ["", "", "", "", ""]);
    // 經過 JSON 存進資料庫再讀出來，型別也還是字串。
    const stored = JSON.parse(JSON.stringify(normalize({ ...minimal, template: ["food"], style: ["night"], palette: ["aizome"] })));
    assert.deepEqual([stored.template, stored.look, stored.palette], ["service", defaultLook("service").look, defaultLook("service").palette]);
    assert.ok(!("style" in stored));
  });

  it("每個欄位都有長度上限", () => {
    const section = { eyebrow: long, title: long, lead: long };
    const content = normalize({
      name: long,
      tagline: long,
      hero: { eyebrow: long, headline: [long], lead: long },
      features: { ...section, list: [{ title: long, text: long }] },
      items: { ...section, list: [{ name: long, note: long, text: long, tags: [long] }] },
      story: { eyebrow: long, title: long, quote: [long], text: long },
      info: [{ label: long, value: long }],
      contact: { title: long, text: long },
      missing: [long],
    });
    const lengths = (value) =>
      typeof value === "string" ? [...value].length : Array.isArray(value) ? value.map(lengths) : Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, lengths(entry)]));
    assert.deepEqual(lengths(content), {
      template: 7,
      look: Object.fromEntries(AXIS_IDS.map((axis) => [axis, content.look[axis].length])),
      palette: content.palette.length,
      name: 24,
      tagline: 40,
      hero: { eyebrow: 30, headline: [16], lead: 90 },
      features: { eyebrow: 24, title: 24, lead: 80, list: [{ title: 14, text: 70 }] },
      items: { eyebrow: 24, title: 24, lead: 80, list: [{ name: 16, icon: 0, note: 28, text: 80, tags: [8], photo: 0 }] },
      story: { eyebrow: 24, title: 24, quote: [14], text: 320 },
      info: [{ label: 10, value: 60 }],
      contact: { title: 28, text: 80 },
      photos: { hero: 0, story: 0, gallery: [] },
      missing: [20],
    });
    // 長度以「字」計算，不會把表情符號切成一半。
    const emoji = normalize({ name: "😀".repeat(50), hero: { headline: ["😀".repeat(50)] } });
    assert.equal(emoji.name, "😀".repeat(24));
    assert.equal(emoji.hero.headline[0], "😀".repeat(16));
  });

  it("每個清單都有數量上限", () => {
    const many = (item) => Array.from({ length: 50 }, () => structuredClone(item));
    const content = normalize({
      ...minimal,
      hero: { headline: many("行") },
      features: { list: many({ title: "特色", text: "說明" }) },
      items: { list: many({ name: "品項", tags: many("標籤") }) },
      story: { quote: many("句"), text: "故事" },
      info: many({ label: "電話", value: "0912" }),
      missing: many("地址"),
    });
    assert.equal(content.hero.headline.length, 3);
    assert.equal(content.features.list.length, 3);
    assert.equal(content.items.list.length, 6);
    for (const item of content.items.list) assert.equal(item.tags.length, 3);
    assert.equal(content.story.quote.length, 3);
    assert.equal(content.info.length, 6);
    assert.equal(content.missing.length, 6);
  });

  it("只留認得的欄位", () => {
    const content = normalize({
      ...minimal,
      html: "<script>alert(1)</script>",
      css: "body{display:none}",
      slug: "admin",
      hero: { headline: ["標題"], image: "https://evil.test/x.png", href: "javascript:alert(1)" },
      items: { list: [{ name: "品項", image: "https://evil.test/x.png", url: "https://evil.test", html: "<b>x</b>" }] },
      info: [{ label: "電話", value: "0912", href: "javascript:alert(1)" }],
    });
    assert.deepEqual(Object.keys(content), ["template", "look", "palette", "name", "tagline", "hero", "features", "items", "story", "info", "contact", "photos", "missing"]);
    assert.deepEqual(Object.keys(content.hero), ["eyebrow", "headline", "lead"]);
    assert.deepEqual(Object.keys(content.items.list[0]), ["name", "icon", "note", "text", "tags", "photo"]);
    // 沒有 image、url 這種欄位；照片只有 photos 與品項的 photo，而且只收代號（見下面「照片」的測試）。
    assert.deepEqual(content.photos, { hero: "", story: "", gallery: [] });
    assert.deepEqual(content.info, [{ label: "電話", value: "0912" }]);
    assert.doesNotMatch(JSON.stringify(content), /evil\.test|javascript:|<script|display:none/);
  });

  it("型別亂七八糟也不會出錯，只是當作沒填", () => {
    for (const junk of [null, undefined, 0, 1, true, [], [1, [2], { a: 3 }, null], {}, { list: "不是清單" }, { list: [null, 1, "x", [], {}] }, () => 1]) {
      const content = normalize({
        template: junk,
        palette: junk,
        name: "店",
        tagline: junk,
        hero: { eyebrow: junk, headline: ["標題", junk], lead: junk },
        features: junk,
        items: junk,
        story: junk,
        info: junk,
        contact: junk,
        photos: junk,
        missing: junk,
      });
      assert.notEqual(content, null);
      assert.deepEqual(content.photos, { hero: "", story: "", gallery: [] });
      assert.equal(content.template, "service");
      assert.equal(content.tagline, "");
      assert.deepEqual(content.hero, { eyebrow: "", headline: ["標題"], lead: "" });
      assert.deepEqual(content.features.list, []);
      assert.deepEqual(content.items.list, []);
      assert.deepEqual(content.story, { eyebrow: "", title: "", quote: [], text: "" });
      assert.deepEqual(content.info, []);
      assert.deepEqual(content.contact, { title: "", text: "" });
      assert.deepEqual(content.missing.filter((item) => typeof item !== "string" || !item), []);
      assert.equal(normalize({ name: junk, hero: { headline: ["標題"] } }), null);
      const nested = normalize({
        ...minimal,
        features: { list: [junk, { title: junk, text: "說明" }, { title: "特色", text: junk }] },
        items: { list: [junk, { name: junk }, { name: "品項", icon: junk, note: junk, text: junk, tags: junk, photo: junk }] },
        photos: { hero: junk, story: junk, gallery: [junk, junk] },
        story: { quote: junk, text: junk },
        info: [junk, { label: junk, value: "0912" }, { label: "電話", value: junk }],
      });
      assert.deepEqual(nested.features.list, []);
      assert.deepEqual(nested.items.list, [{ name: "品項", icon: "", note: "", text: "", tags: [], photo: "" }]);
      assert.deepEqual(nested.info, []);
      assert.deepEqual(nested.photos, { hero: "", story: "", gallery: [] });
    }
  });

  it("主標題可以是一個字串；缺少標題或內文的項目整筆拿掉", () => {
    const content = normalize({
      name: "店",
      hero: { headline: "一行標題" },
      features: { list: [{ title: "只有標題" }, { text: "只有內文" }, { title: "特色", text: "說明" }] },
      items: { list: [{ text: "沒有名稱" }, { name: "品項" }] },
      info: [{ label: "電話" }, { value: "0912" }, { label: "電話", value: "0912" }],
      missing: ["", "地址", 5],
    });
    assert.deepEqual(content.hero.headline, ["一行標題"]);
    assert.deepEqual(content.features.list, [{ title: "特色", text: "說明" }]);
    assert.deepEqual(content.items.list, [{ name: "品項", icon: "", note: "", text: "", tags: [], photo: "" }]);
    assert.deepEqual(content.info, [{ label: "電話", value: "0912" }]);
    assert.deepEqual(content.missing, ["地址"]);
  });

  it("去掉控制字元與看不見的排版字元；只有故事內文可以分段", () => {
    const content = normalize({
      name: "  店\u202e名\u0000\n第二行\u200b  ",
      hero: { headline: ["標\ufeff題\t一"] },
      story: { text: "第一段\r\n\r\n\r\n\r\n第二段\u0007\n同一段" },
    });
    assert.equal(content.name, "店名 第二行");
    assert.deepEqual(content.hero.headline, ["標題 一"]);
    // 段落最多空一行，換行前後的空白也拿掉。
    assert.equal(content.story.text, "第一段\n\n第二段\n同一段");
    assert.equal(normalize({ ...minimal, story: { text: " 甲 \t 乙 \n \n \n 丙\u2028丁\u2029戊\r己 " } }).story.text, "甲 乙\n\n丙\n丁\n戊\n己");
    // 其他欄位不能分段：換行變成空白。
    assert.equal(normalize({ ...minimal, tagline: "甲\n乙\r\n丙\u2028丁" }).tagline, "甲 乙 丙 丁");
  });

  it("看不見的字元全部拿掉：格式字元、韓文填充字元、標籤字元", () => {
    const name = (value) => normalize({ ...minimal, name: value })?.name;
    for (const hidden of [
      "\u00ad", // 軟連字號
      "\u061c", "\u200e", "\u200f", "\u202a", "\u202e", "\u2066", "\u2069", // 方向控制
      "\u200b", "\u200c", "\u200d", "\u2060", "\u2064", "\ufeff", // 零寬字元
      "\u180e", "\ufff9", "\ufffb", "\u{1d173}", // 其他格式字元
      "\u115f", "\u1160", "\u3164", "\uffa0", // 看起來是空白的韓文填充字元
      "\u{e0001}", "\u{e0020}", "\u{e0041}", "\u{e007f}", "\u{e0100}", "\u{e01ef}", "\u{e0fff}", // 標籤字元那一整段
    ]) {
      const code = hidden.codePointAt(0).toString(16);
      assert.equal(name(`小${hidden}巷${hidden}${hidden}`), "小巷", code);
      // 整個名稱只有看不見的字，等於沒填。
      assert.equal(name(hidden.repeat(3)), undefined, code);
      assert.equal(name(` ${hidden} `), undefined, code);
    }
    // 每一個文字欄位都一樣，不只名稱。
    const content = normalize({
      name: "店\u3164",
      tagline: "副\u200b標",
      hero: { eyebrow: "小\u00ad標", headline: ["標\u{e0041}題"], lead: "引\u115f言" },
      features: { list: [{ title: "特\u202e色", text: "說\ufeff明" }] },
      items: { list: [{ name: "品\u2060項", note: "備\u1160註", text: "說\uffa0明", tags: ["標\u200d籤"] }] },
      story: { title: "故\u061c事", quote: ["金\u200c句"], text: "內\u{e007f}文" },
      info: [{ label: "電\u3164話", value: "09\u200b12" }],
      contact: { title: "聯\u00ad絡", text: "說\u202a明" },
      missing: ["地\u115f址"],
    });
    assert.doesNotMatch(JSON.stringify(content), /[\p{Cf}\u115f\u1160\u3164\uffa0\u{e0000}-\u{e0fff}]/u);
    assert.deepEqual(content.info, [{ label: "電話", value: "0912" }]);
    assert.deepEqual(content.items.list[0], { name: "品項", icon: "", note: "備註", text: "說明", tags: ["標籤"], photo: "" });
    // 表情符號裡的連接字元（ZWJ）也會被拿掉，表情會拆開，但不會壞掉。
    assert.equal(name("👨\u200d👩\u200d👧"), "👨👩👧");
    // 一般的空白、全形空白照常整理成一個空白。
    assert.equal(name("小巷\u3000 \u00a0咖啡"), "小巷 咖啡");
  });

  it("落單的代理字元會被拿掉，成對的（表情符號）留著", () => {
    const name = (value) => normalize({ ...minimal, name: value }).name;
    assert.equal(name("小\ud83d巷"), "小巷");
    assert.equal(name("小\ude00巷"), "小巷");
    assert.equal(name("\ude00\ud83d小巷\ud83d"), "小巷");
    assert.equal(name("小😀巷"), "小😀巷");
    // 輸入先切到上限的四倍（副標是 160 個 UTF-16 單位）；剛好切在表情符號中間時，剩下的半個字不會留下來。
    const tagline = (value) => normalize({ ...minimal, tagline: value }).tagline;
    assert.equal(tagline(`${"\u200b".repeat(158)}😀`), "😀");
    assert.equal(tagline(`${"\u200b".repeat(159)}😀`), "");
    assert.equal(tagline(`${"\u200b".repeat(160)}😀`), "");
  });

  it("疊在同一個字上的組合符號最多留兩個", () => {
    const name = (value) => normalize({ ...minimal, name: value }).name;
    const marks = (value) => (value.match(/\p{M}/gu) ?? []).length;
    assert.equal(name(`字${"\u0e49".repeat(40)}`), "字\u0e49\u0e49");
    assert.equal(name(`字${"\u0e49".repeat(2)}`), "字\u0e49\u0e49");
    assert.equal(name("字\u0e49"), "字\u0e49");
    // 每個字各算各的。
    assert.equal(name(`甲${"\u0e49".repeat(9)}乙${"\u0e49".repeat(9)}`), "甲\u0e49\u0e49乙\u0e49\u0e49");
    // 不同種類的組合符號混著疊、中間夾看不見的字元，一樣算在一起。
    const zalgo = name(`Z${"\u0301\u0489\u20dd\u0e49\ufe0f\u200b\u034f".repeat(10)}`);
    assert.ok(zalgo.startsWith("Z") || zalgo.startsWith("\u0179"));
    assert.ok(marks(zalgo) <= 2 && [...zalgo].length <= 3, JSON.stringify(zalgo));
    assert.doesNotMatch(normalize({ ...minimal, story: { text: `段${"\u0300".repeat(500)}\n\n落${"\u0489".repeat(500)}` } }).story.text, /\p{M}{3}/u);
    // 正常的組合字不受影響：會先合成一個字。
    assert.equal(name("e\u0301"), "\u00e9");
    assert.equal(name("が"), "が");
    assert.equal(name("ก\u0e31\u0e49"), "ก\u0e31\u0e49");
  });

  it("夾著看不見的字元時，整理一次和整理兩次的結果要一樣", () => {
    for (const value of ["e\u200b\u0301", "か\u200d\u3099", "a\u00ad\u0308"]) {
      const once = normalize({ ...minimal, name: value }).name;
      assert.equal(normalize({ ...minimal, name: once }).name, once, JSON.stringify(value));
      assert.doesNotMatch(once, /\p{Cf}/u, JSON.stringify(value));
    }
    // 看不見的字元在合成之前就拿掉，所以夾在中間也會合成一個字。
    assert.equal(normalize({ ...minimal, name: "e\u200b\u0301" }).name, "\u00e9");
  });

  it("整理過的內容再整理一次不會變", () => {
    for (const content of samples()) assert.deepEqual(normalize(content), content);
    assert.deepEqual(normalize(JSON.parse(JSON.stringify(normalize(minimal)))), normalize(minimal));
  });
});

describe("generate()：模擬生成", () => {
  const phone = /\d{4}|@|https?:|line|ig\b|電話|手機|信箱/i;

  it("RULES 有匯出，寫明不可以編造事實與規定、缺的資料放哪裡", () => {
    assert.ok(Array.isArray(RULES) && RULES.length >= 4);
    for (const rule of RULES) assert.ok(typeof rule === "string" && rule.length > 10);
    const rules = RULES.join("\n");
    for (const word of ["不要編造", "電話", "地址", "營業時間", "價格", "規定", "info", "missing"]) assert.ok(rules.includes(word), word);
    // 後來加的：不替客戶加形容、同一件事最多兩次、沒話說就留空、三個欄位只能來自客戶、主標題每行 8 個字。
    for (const word of ["形容", "湊字數", "留空", "只能來自客戶自己填的欄位", "只列客戶提到的項目", "最多出現兩次", "hero.lead", "tags", "eyebrow", "不超過 8 個字", "繁體中文"]) {
      assert.ok(rules.includes(word), word);
    }
    assert.equal(RULES.length, 9);
    assert.equal(new Set(RULES).size, RULES.length);
  });

  it("範例自己也遵守 RULES", () => {
    for (const content of samples()) {
      const where = content.name;
      // 主標題每行不超過 8 個字。
      for (const line of content.hero.headline) assert.ok([...line].length <= 8, `${where}：${line}`);
      // 小標不和標題講同一件事。
      for (const block of [content.features, content.items, content.story]) assert.ok(!block.eyebrow || !block.title.includes(block.eyebrow), where);
      // 特色與品項都有說明，不是只有標題；標籤不重複品項名稱。
      assert.ok(content.features.list.length >= 2, where);
      assert.equal(content.items.list.length, 3, where);
      for (const item of content.items.list) {
        assert.ok(item.text, `${where}：${item.name}`);
        for (const tag of item.tags) assert.ok(tag !== item.name, tag);
      }
      // 不編數字（電話、價格、年資……）、不放網址。
      const copy = JSON.stringify({ ...content, missing: [] });
      assert.doesNotMatch(copy, /\d|https?:|www\.|@/, where);
      // 地址、營業時間、聯絡方式只能來自客戶自己填的欄位，範例裡不會有。
      for (const { label } of content.info) assert.doesNotMatch(label, /地址|營業|聯絡|電話|Email|IG|LINE/i, where);
      assert.equal(new Set(content.missing).size, content.missing.length, where);
    }
  });

  it("範例文案對應的是範例介紹，不是客戶實際寫的話：關鍵字對到就整份拿去用，所以一定標成模擬", async () => {
    const a = await generate({}, { prompt: "阿嬤的麵店，在基隆賣乾麵" });
    const b = await generate({}, { prompt: PROMPTS.food });
    // 文案是同一份範例；風格與配色跟著各自那段話走，所以兩家店長得不一樣。
    const plain = ({ content: { look, palette, ...rest }, ...other }) => ({ ...other, content: rest });
    assert.deepEqual(plain(a), plain(b));
    assert.deepEqual({ look: a.content.look, palette: a.content.palette }, compose("food", "阿嬤的麵店，在基隆賣乾麵", { photo: true, items: 3 }));
    assert.notEqual(lookKey("food", a.content.look, a.content.palette), lookKey("food", b.content.look, b.content.palette));
    assert.equal(a.simulated, true);
    assert.equal(a.content.name, "小巷咖啡");
    assert.equal((await generate({}, { prompt: PROMPTS.none })).simulated, true);
  });

  it("目前都是模擬，回傳的內容都通過 normalize()", async () => {
    for (const prompt of Object.values(PROMPTS)) {
      const { content, simulated } = await generate({}, { prompt, contact: "" });
      assert.equal(simulated, true);
      assert.deepEqual(normalize(content), content);
    }
  });

  it("依關鍵字挑三種版型，對不到就用服務業版型", async () => {
    const pick = async (prompt) => (await generate({}, { prompt, contact: "" })).content;
    assert.equal((await pick(PROMPTS.food)).template, "food");
    assert.equal((await pick(PROMPTS.service)).template, "service");
    assert.equal((await pick(PROMPTS.portfolio)).template, "portfolio");
    const none = await pick(PROMPTS.none);
    assert.equal(none.template, "service");
    assert.equal(none.name, "阿明的店");
    assert.deepEqual(none.hero, { eyebrow: "", headline: ["阿明的店"], lead: PROMPTS.none });
    assert.deepEqual([none.features.list, none.items.list, none.story.text, none.info], [[], [], "", []]);
    assert.equal((await pick("，。！")).name, "我的網站");
    const picked = await pick(PROMPTS.food);
    assert.deepEqual({ look: picked.look, palette: picked.palette }, compose("food", PROMPTS.food, { photo: true, items: 3 }));
    // 名稱與引言依「字」切，不會把表情符號切成一半。
    const emoji = await pick(`${"一".repeat(15)}😀二三 ${"😀".repeat(200)}`);
    assert.equal(emoji.name, `${"一".repeat(15)}😀`);
    assert.equal(emoji.hero.lead, `${"一".repeat(15)}😀二三 ${"😀".repeat(71)}`);
    assert.doesNotMatch(JSON.stringify(emoji), /\\ud[89a-f]|\ufffd/i);
    assert.deepEqual(samples().map((content) => content.template), ["food", "service", "portfolio"]);
  });

  it("絕對不自己編聯絡方式：沒填就沒有，並提醒客戶補上", async () => {
    for (const prompt of Object.values(PROMPTS)) {
      const { content } = await generate({}, { prompt, contact: "" });
      assert.ok(!content.info.some((row) => row.label === "聯絡方式"), prompt);
      for (const row of content.info) assert.doesNotMatch(`${row.label}${row.value}`, phone, prompt);
      assert.doesNotMatch(`${content.contact.title}${content.contact.text}`, phone, prompt);
      assert.equal(content.missing[0], REMINDER);
    }
    for (const content of samples()) assert.ok(!content.info.some((row) => row.label === "聯絡方式"));
  });

  it("客戶填的聯絡方式原樣放進 info，一次只放一筆", async () => {
    for (const prompt of Object.values(PROMPTS)) {
      for (let round = 0; round < 2; round += 1) {
        const { content } = await generate({}, { prompt, contact: "0912-345-678" });
        assert.deepEqual(content.info.filter((row) => row.label === "聯絡方式"), [{ label: "聯絡方式", value: "0912-345-678" }], prompt);
        assert.deepEqual(content.info.at(-1), { label: "聯絡方式", value: "0912-345-678" });
        assert.ok(!content.missing.includes(REMINDER));
      }
    }
  });

  it("對不到範例時，提醒清單裡的聯絡方式不會重複", async () => {
    for (const contact of ["", "0912-345-678"]) {
      const { content } = await generate({}, { prompt: PROMPTS.none, contact });
      assert.deepEqual(content.missing, contact ? ["服務或產品", "關於你的介紹"] : [REMINDER, "服務或產品", "關於你的介紹"]);
    }
  });

  it("客戶填的地址與時間原樣放進 info，標籤跟著版型走，排在範例的事實後面、聯絡方式前面，並從提醒清單拿掉", async () => {
    const fields = { address: "台南市中西區", hours: "週二到週日 10:00–18:00", contact: "IG：@alley" };
    const contact = { label: "聯絡方式", value: fields.contact };
    // [範例裡留下來的事實, 地址的標籤, 時間的標籤, 還要提醒的]
    const EXPECTED = {
      food: [[{ label: "公休日", value: "每週一" }], "地址", "營業時間", ["價格"]],
      service: [[], "服務地區", "服務時間", ["收費方式"]],
      portfolio: [[], "所在地", "方便聯絡的時間", ["作品連結", "合作過的案子"]],
      // 對不到範例時用服務業的標籤。
      none: [[], "服務地區", "服務時間", ["服務或產品", "關於你的介紹"]],
    };
    for (const [key, [kept, addressLabel, hoursLabel, left]] of Object.entries(EXPECTED)) {
      const prompt = PROMPTS[key];
      const base = (await generate({}, { prompt })).content;
      const place = { label: addressLabel, value: fields.address };
      const time = { label: hoursLabel, value: fields.hours };
      const { content } = await generate({}, { prompt, ...fields });
      assert.deepEqual(content.info, [...kept, place, time, contact], prompt);
      assert.deepEqual(content.missing, left, prompt);
      // 只填一項：範例裡講同一件事的那一列換成客戶寫的，其他留著。
      const withoutPlace = base.info.filter((row) => !/所在地|服務範圍|地區|地址/.test(row.label));
      const withoutTime = base.info.filter((row) => !/時間/.test(row.label));
      assert.deepEqual((await generate({}, { prompt, address: fields.address })).content.info, [...withoutPlace, place], prompt);
      assert.deepEqual((await generate({}, { prompt, hours: fields.hours })).content.info, [...withoutTime, time], prompt);
      // 同一種標籤不會出現兩次。
      for (const filled of [content, (await generate({}, { prompt, address: fields.address })).content, (await generate({}, { prompt, hours: fields.hours })).content]) {
        const labels = filled.info.map((row) => row.label);
        assert.equal(new Set(labels).size, labels.length, prompt);
      }
      // 範例的內容每次都是新的一份，不會被上一位客戶填的資料汙染。
      assert.deepEqual((await generate({}, { prompt })).content, base, prompt);
    }
    // 沒填的時候，範例裡的地區與時間照樣放。
    assert.deepEqual((await generate({}, { prompt: PROMPTS.food })).content.info, [{ label: "所在地", value: "台南" }, { label: "公休日", value: "每週一" }]);
    assert.deepEqual((await generate({}, { prompt: PROMPTS.service })).content.info, [{ label: "服務範圍", value: "大台北地區" }, { label: "服務時間", value: "週一到週六" }]);
    assert.deepEqual((await generate({}, { prompt: PROMPTS.service, address: fields.address })).content.info, [{ label: "服務時間", value: "週一到週六" }, { label: "服務地區", value: fields.address }]);
    assert.deepEqual((await generate({}, { prompt: PROMPTS.service, hours: fields.hours })).content.info, [{ label: "服務範圍", value: "大台北地區" }, { label: "服務時間", value: fields.hours }]);
    assert.deepEqual((await generate({}, { prompt: PROMPTS.service })).content.missing, [REMINDER, "收費方式"]);
  });

  it("範例裡的圖示都在清單上，配色屬於自己的版型", () => {
    for (const content of samples()) {
      assert.ok(valid(content.template, content.look, content.palette));
      for (const item of content.items.list) assert.ok(ICONS.includes(item.icon), item.name);
    }
  });
});
