import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { normalize, TEMPLATES } from "../src/content.js";
import { generate, RULES, samples } from "../src/generate.js";
import { readForm, sameOrigin } from "../src/http.js";
import { ICONS } from "../src/icons.js";
import { BODY_MAX, CONTACT_MAX, EXTRA_MAX, PROMPT_MAX } from "../src/limits.js";
import { donePage, siteIcon, sitePage } from "../src/pages.js";
import { SITE_CSS, THEME } from "../src/site-css.js";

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
        resolve({ status: response.statusCode, headers: response.headers, text: Buffer.concat(chunks).toString("utf8") }),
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
  return { slug, location, cookies, cookie, response, done: done.text, guest: guest.text, site: site.text };
}

const count = (text, part) => text.split(part).length - 1;
const esc = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const section = (html, id) => html.includes(`aria-labelledby="${id}"`);
// 完成頁「網站上還沒有這些」清單裡的項目。
const missing = (html) => [...html.matchAll(/<li>([^<]*)<\/li>/g)].map((match) => match[1]);
const hrefs = (html) => [...html.matchAll(/\shref="([^"]*)"/g)].map((match) => match[1]);
// 資訊區塊的一列。
const row = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
// 每個客戶網站都有的連結：頁內錨點、樣式、小圖示、字體、回後台首頁。除此之外只會多出聯絡方式的連結。
const FIXED = /^(#[a-z]+|\/_z\/site\.css|\/_z\/icon\.svg|https:\/\/fonts\.gstatic\.com|https:\/\/fonts\.googleapis\.com\/css2\?[^"]*|http:\/\/sites\.test)$/;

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
    assert.ok(site.includes('<div class="site t-food p-terracotta">'));
    assert.ok(site.includes("<title>小巷咖啡｜台南巷子裡的手沖咖啡與自家烘焙</title>"));
    assert.ok(site.includes("<h1><span>轉進巷子，</span><span>慢慢喝一杯。</span></h1>"));
    assert.ok(site.includes('<div class="emblem"'));
    // 特色三項，餐飲不放編號；品項三張卡片，每張都有圖示與說明。
    assert.ok(site.includes('<ol class="feature-list count-3">'));
    assert.ok(!site.includes('class="number"'));
    assert.equal(count(site, '<li class="card">'), 3);
    assert.equal(count(site, '<svg class="icon"'), 3);
    assert.equal(count(site, '<p class="text">'), 3);
    assert.ok(site.includes('<ul class="tags"><li>週末限定</li></ul>'));
    assert.ok(site.includes('<div class="quote">'));
    // 區塊順序：特色 → 品項 → 故事 → 來店資訊。
    const order = ["features", "items", "story", "contact"].map((id) => site.indexOf(`aria-labelledby="${id}"`));
    assert.ok(order.every((index) => index > 0));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(site.includes(`<dl class="info">${row("所在地", "台南")}${row("公休日", "每週一")}</dl>`));
  });

  it("服務業版型", async () => {
    const { done, site } = await create({ prompt: PROMPTS.service });
    assert.ok(done.includes("服務業版型"));
    assert.ok(site.includes('<div class="site t-service p-navy">'));
    assert.ok(site.includes("晨光居家清潔"));
    assert.ok(site.includes('<div class="panel">'));
    assert.equal(count(site, '<li class="row">'), 3);
    assert.equal(count(site, '<p class="text">'), 3);
    // 特色三項，有編號。區塊順序：服務項目 → 特色 → 關於我們 → 聯絡。
    assert.ok(site.includes('<ol class="feature-list count-3">'));
    assert.ok(site.includes('<span class="number" aria-hidden="true">03</span>'));
    const order = ["items", "features", "story", "contact"].map((id) => site.indexOf(`aria-labelledby="${id}"`));
    assert.ok(order.every((index) => index > 0));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(site.includes(`<dl class="info">${row("服務範圍", "大台北地區")}${row("服務時間", "週一到週六")}</dl>`));
    // 服務業版型不載入思源宋體；另外兩種才載入。
    assert.ok(!site.includes("fonts.googleapis.com"));
  });

  it("個人作品版型", async () => {
    const { done, site } = await create({ prompt: PROMPTS.portfolio });
    assert.ok(done.includes("個人作品版型"));
    assert.ok(site.includes('<div class="site t-portfolio p-ink">'));
    assert.ok(site.includes("林予安"));
    assert.ok(site.includes('<div class="disc"'));
    assert.ok(site.includes('<span class="badge pattern-1"'));
    assert.ok(site.includes('<ol class="feature-list count-2">'));
    assert.equal(count(site, '<p class="text">'), 3);
    assert.ok(site.includes('<section class="story plain"'));
    assert.ok(!site.includes('<div class="quote">'));
    // 區塊順序：接案項目 → 關於我 → 合作方式；沒有客戶給的資料，所以沒有聯絡區塊。
    const order = ["items", "story", "features"].map((id) => site.indexOf(`aria-labelledby="${id}"`));
    assert.ok(order.every((index) => index > 0));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(site.includes("fonts.googleapis.com"));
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
    assert.ok(site.includes('<div class="site t-service p-navy">'));
    assert.ok(site.includes("<title>阿明的店</title>"));
    assert.ok(site.includes("<h1><span>阿明的店</span></h1>"));
    assert.ok(site.includes(`<p class="lead">${PROMPTS.none}</p>`));
    for (const id of ["features", "items", "story", "contact"]) assert.ok(!section(site, id), id);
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
    const box = site.slice(site.indexOf('<section class="contact"'));
    assert.ok(!box.includes('class="button"'));
    assert.equal(missing(done)[0], REMINDER);
  });

  it("聯絡資料只出現在聯絡區塊，頁尾不再重複", async () => {
    const { site } = await create({ prompt: PROMPTS.food, contact: "0912-345-678", address: "民生路一號", hours: "十點到六點" });
    assert.equal(count(site, '<dl class="info">'), 1);
    const footer = site.slice(site.indexOf('<footer class="bottom">'));
    assert.ok(footer.length > 100);
    assert.doesNotMatch(footer, /<dl|<dt|0912|tel:|民生路|十點|台南|每週一/);
    for (const text of ["0912-345-678", "民生路一號", "十點到六點", "每週一"]) assert.equal(count(site, text), 1, text);
    // 頁尾只有名稱、選單，以及回後台的連結。
    assert.deepEqual(hrefs(footer), ["#features", "#items", "#story", "#contact", HOME]);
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
      assert.ok(site.includes(`<p class="buttons"><a class="button" href="${href}"${external}>${action}<span aria-hidden="true"> →</span></a></p>`), contact);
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
    assert.ok(site.includes('<a class="button" href="#contact">聯絡我們'));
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
    for (const html of [done, site]) assert.doesNotMatch(html, /<script|<\/script/i);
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
    const { done, site } = await create({ prompt, contact });
    for (const html of [done, site]) assert.doesNotMatch(html, hostile);
    assert.ok(done.includes("「&lt;script&gt;alert(1)」"));
    assert.ok(site.includes("<title>&lt;script&gt;alert(1)</title>"));
    assert.ok(site.includes("<h1><span>&lt;script&gt;alert(1)</span></h1>"));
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
      assert.doesNotMatch(site, /\ssrc=["']/);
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
    assert.ok(long.site.includes(`<p class="lead">店 ${"😀".repeat(88)}</p>`));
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

  it("後台只收 GET 與 POST，POST 只有首頁收", async () => {
    const { slug } = await create({ prompt: PROMPTS.none });
    for (const method of ["PUT", "PATCH", "DELETE"]) assert.equal((await send(BASE, "/", { method, headers: SAME })).status, 405, method);
    const response = await send(BASE, `/done/${slug}`, { method: "POST", headers: { ...SAME, "content-type": FORM }, body: "prompt=a" });
    assert.equal(response.status, 404);
    assert.equal((await send(BASE, `/done/${slug}`, { method: "POST", headers: { "content-type": FORM }, body: "prompt=a" })).status, 403);
  });
});

describe("每一頁的安全設定", () => {
  // forms：後台的表單頁與完成頁。sites：客戶的網站。lost：兩邊的「找不到」。
  let forms;
  let sites;
  let lost;
  before(async () => {
    const made = [];
    for (const prompt of Object.values(PROMPTS)) made.push(await create({ prompt, contact: "0912-345-678" }));
    forms = [await send(BASE), await post({ prompt: "" }), await post({ prompt: PROMPTS.none, address: "址".repeat(EXTRA_MAX + 1) })];
    for (const { location, cookie } of made) forms.push(await send(BASE, location), await send(BASE, location, { headers: { cookie } }));
    sites = await Promise.all(made.map(({ slug }) => send(`${slug}.${BASE}`)));
    lost = [await send(BASE, "/nothing"), await send(`site-nothere1.${BASE}`), await send(`${made[0].slug}.${BASE}`, "/nothing")];
    assert.deepEqual([forms.length, sites.length, lost.length], [11, 4, 3]);
  });

  it("標頭禁止腳本、外部資源只開放 Google Fonts", () => {
    for (const response of [...forms, ...sites, ...lost]) {
      const policy = response.headers["content-security-policy"];
      assert.match(policy, /default-src 'none'/);
      assert.match(policy, /form-action 'self'/);
      assert.match(policy, /base-uri 'none'/);
      assert.match(policy, /frame-ancestors 'none'/);
      assert.doesNotMatch(policy, /script-src|unsafe|\*|data:|connect-src/);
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

  it("頁面裡沒有腳本、行內樣式、事件屬性或外部圖片", () => {
    for (const { text } of [...forms, ...sites, ...lost]) {
      assert.doesNotMatch(text, /<script|<style|<iframe|<img|<object|<embed|<base|javascript:/i);
      assert.doesNotMatch(text, /\sstyle=|\son[a-z]+=|\ssrc=/i);
    }
  });

  it("樣式檔不載入任何外部資源", async () => {
    for (const path of ["/_z/style.css", "/_z/site.css"]) {
      const response = await send(BASE, path);
      assert.equal(response.status, 200);
      assert.match(response.headers["content-type"], /^text\/css/);
      assert.equal(response.headers["x-content-type-options"], "nosniff");
      assert.doesNotMatch(response.text, /url\(|@import|https?:|expression\(/i);
    }
    assert.equal((await send(BASE, "/_z/site.css")).text, SITE_CSS);
    // 沒有空白的長字（網址、一長串英數字）會自己折行，不會把版面撐破。
    assert.ok(SITE_CSS.includes(":where(.site) :is(h1,h2,h3,p,li,dd,.brand-name){overflow-wrap:anywhere}"));
  });
});

describe("分享預覽與小圖示", () => {
  it("客戶的網站有 og:* 與 theme-color，沒有 og:image；後台的頁面沒有", async () => {
    const { site, done } = await create({ prompt: PROMPTS.food });
    for (const meta of [
      '<meta property="og:type" content="website">',
      '<meta property="og:site_name" content="小巷咖啡">',
      '<meta property="og:title" content="小巷咖啡｜台南巷子裡的手沖咖啡與自家烘焙">',
      // 這份範例沒有引言，說明改用副標。
      '<meta property="og:description" content="台南巷子裡的手沖咖啡與自家烘焙">',
      '<meta name="description" content="台南巷子裡的手沖咖啡與自家烘焙">',
      `<meta name="theme-color" content="${THEME.terracotta.brand}">`,
      '<link rel="icon" href="/_z/icon.svg" type="image/svg+xml">',
    ]) {
      assert.equal(count(site, meta), 1, meta);
    }
    assert.doesNotMatch(site, /og:image|og:url|twitter:/);
    for (const html of [done, (await send(BASE)).text, (await send(BASE, "/nothing")).text]) assert.doesNotMatch(html, /og:|theme-color|rel="icon"/);
    const plain = await create({ prompt: PROMPTS.none });
    assert.ok(plain.site.includes('<meta property="og:title" content="阿明的店">'));
    assert.ok(plain.site.includes(`<meta property="og:description" content="${PROMPTS.none}">`));
    assert.ok(plain.site.includes(`<meta name="theme-color" content="${THEME.navy.brand}">`));
  });

  it("沒有引言也沒有副標時，不放空的說明", async () => {
    const html = await sitePage(normalize({ name: "店", hero: { headline: ["標題"] } }), HOME).text();
    assert.ok(html.includes('<meta property="og:title" content="店">'));
    assert.doesNotMatch(html, /og:description|name="description"/);
    assert.deepEqual(Object.keys(THEME).sort(), Object.values(TEMPLATES).flatMap(({ palettes }) => palettes).sort());
    for (const { brand, on } of Object.values(THEME)) for (const color of [brand, on]) assert.match(color, /^#[0-9a-f]{6}$/);
  });

  it("小圖示：品牌色的底加上名稱的第一個字", async () => {
    for (const [prompt, letter, palette, shape] of [
      [PROMPTS.food, "小", "terracotta", "<circle "],
      [PROMPTS.service, "晨", "navy", "<rect "],
      [PROMPTS.portfolio, "林", "ink", "<circle "],
      ["😀樂園 賣開心", "😀", "navy", "<rect "],
    ]) {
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
      // 頁首、頁尾的標誌也是同一個字。
      assert.equal(count(site, `<span class="mark" aria-hidden="true">${letter}</span>`), 2, prompt);
    }
  });

  it("小圖示直接由內容算出來，壞資料也不會出錯", async () => {
    const svg = await siteIcon(normalize({ name: "<b>", template: "portfolio", palette: "plum", hero: { headline: ["標題"] } })).text();
    assert.ok(svg.includes(`<circle cx="32" cy="32" r="32" fill="${THEME.plum.brand}"/>`));
    assert.ok(svg.endsWith(`fill="${THEME.plum.on}">&lt;</text></svg>`));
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

  it("版型、配色、圖示只能從清單裡選", () => {
    assert.deepEqual(Object.keys(TEMPLATES), ["food", "service", "portfolio"]);
    for (const template of ["", "blog", "FOOD", "constructor", "__proto__", "toString", 1, null, ["blog"], {}]) {
      const content = normalize({ ...minimal, template, palette: "forest" });
      assert.equal(content.template, "service");
      assert.equal(content.palette, "navy");
    }
    for (const [template, { palettes }] of Object.entries(TEMPLATES)) {
      assert.equal(palettes.length, 2);
      for (const palette of palettes) assert.equal(normalize({ ...minimal, template, palette }).palette, palette);
      // 別的版型的配色、自己編的配色都換回該版型的第一個。
      for (const palette of ["", "red", "#ff0000", "p-ink x", 3, null, ...Object.values(TEMPLATES).flatMap((other) => other.palettes).filter((name) => !palettes.includes(name))]) {
        assert.equal(normalize({ ...minimal, template, palette }).palette, palettes[0]);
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
      const content = normalize({ ...minimal, template, palette: "terracotta" });
      assert.deepEqual([content.template, content.palette], ["service", "navy"]);
    }
    for (const palette of named("terracotta")) assert.equal(normalize({ ...minimal, template: "food", palette }).palette, "forest");
    for (const palette of named("teal")) assert.equal(normalize({ ...minimal, palette }).palette, "navy");
    const content = normalize({ ...minimal, items: { list: named("cup").map((icon) => ({ name: "品項", icon })) } });
    assert.deepEqual(content.items.list.map((item) => item.icon), ["", "", "", "", ""]);
    // 經過 JSON 存進資料庫再讀出來，型別也還是字串。
    const stored = JSON.parse(JSON.stringify(normalize({ ...minimal, template: ["food"], palette: ["terracotta"] })));
    assert.deepEqual([stored.template, stored.palette], ["service", "navy"]);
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
      palette: 4,
      name: 24,
      tagline: 40,
      hero: { eyebrow: 30, headline: [16], lead: 90 },
      features: { eyebrow: 24, title: 24, lead: 80, list: [{ title: 14, text: 70 }] },
      items: { eyebrow: 24, title: 24, lead: 80, list: [{ name: 16, icon: 0, note: 28, text: 80, tags: [8] }] },
      story: { eyebrow: 24, title: 24, quote: [14], text: 320 },
      info: [{ label: 10, value: 60 }],
      contact: { title: 28, text: 80 },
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
    assert.deepEqual(Object.keys(content), ["template", "palette", "name", "tagline", "hero", "features", "items", "story", "info", "contact", "missing"]);
    assert.deepEqual(Object.keys(content.hero), ["eyebrow", "headline", "lead"]);
    assert.deepEqual(Object.keys(content.items.list[0]), ["name", "icon", "note", "text", "tags"]);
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
        missing: junk,
      });
      assert.notEqual(content, null);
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
        items: { list: [junk, { name: junk }, { name: "品項", icon: junk, note: junk, text: junk, tags: junk }] },
        story: { quote: junk, text: junk },
        info: [junk, { label: junk, value: "0912" }, { label: "電話", value: junk }],
      });
      assert.deepEqual(nested.features.list, []);
      assert.deepEqual(nested.items.list, [{ name: "品項", icon: "", note: "", text: "", tags: [] }]);
      assert.deepEqual(nested.info, []);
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
    assert.deepEqual(content.items.list, [{ name: "品項", icon: "", note: "", text: "", tags: [] }]);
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
    assert.deepEqual(content.items.list[0], { name: "品項", icon: "", note: "備註", text: "說明", tags: ["標籤"] });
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
    assert.deepEqual(a, b);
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
    assert.deepEqual((await pick(PROMPTS.food)).palette, "terracotta");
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
      assert.ok(TEMPLATES[content.template].palettes.includes(content.palette));
      for (const item of content.items.list) assert.ok(ICONS.includes(item.icon), item.name);
    }
  });
});
