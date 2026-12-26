import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { LIMITS, normalize, palettesOf, TEMPLATES } from "../src/content.js";
import { merge } from "../src/drafts.js";
import { carryOver, CUSTOM, describeChanges, INFO_LABELS, lookChoices, PALETTES, parseFields, toFields, WORDS } from "../src/edit.js";
import { editPage, when } from "../src/edit-pages.js";
import { clearFlash, flashCookie, hmac, readFlash } from "../src/http.js";
import { EDIT_BODY_MAX, FLASH_SECONDS, PHOTOS_PER_SITE, PREVIEW_HOURS } from "../src/limits.js";
import { DID, donePage } from "../src/pages.js";
import { CONTACT_LABELS, LABELS, siteBody } from "../src/site-html.js";

// 客戶自己修改網站：表單 → 草稿 → 預覽 → 發布，放棄，回到上一版。
// 用真正的本機 Workers 執行環境與 D1 測試，不模擬。照片用 Python 的 PIL 現做（需要 python3 與 Pillow）。
const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const BASE = "sites.test";
const HOME = `http://${BASE}`;
const PORT = 8797;
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
let server;
let data;
const photos = {};

function send(host, path = "/", { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const call = request({ host: "127.0.0.1", port: PORT, path, method, headers: { host, ...headers } }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, bytes: Buffer.concat(chunks), text: Buffer.concat(chunks).toString("utf8") }));
    });
    call.on("error", reject);
    call.end(body);
  });
}

const FORM = "application/x-www-form-urlencoded";
const SAME = { origin: HOME, "sec-fetch-site": "same-origin" };
// 不是從後台自己的頁面送出的幾種樣子。
const FOREIGN = (site) => [
  {},
  { "sec-fetch-site": "cross-site", origin: "http://evil.test" },
  { "sec-fetch-site": "cross-site", origin: HOME },
  { "sec-fetch-site": "same-site", origin: `http://${site.host}` },
  { "sec-fetch-site": "same-site", origin: HOME },
  { "sec-fetch-site": "none" },
  { origin: "null" },
  { origin: "http://evil.test" },
  { origin: `http://${site.host}` },
  { "sec-fetch-site": "same-origin", origin: "http://evil.test" },
];

const PROMPTS = {
  food: "小巷咖啡，在台南巷子裡賣手沖咖啡和自己烤的司康、肉桂捲，週一公休。",
  service: "晨光居家清潔，大台北定期打掃和冷氣清洗",
  portfolio: "我是林予安，接案插畫師",
};

async function create(prompt = PROMPTS.food, extra = {}) {
  const body = new URLSearchParams({ prompt, ...extra }).toString();
  const response = await send(BASE, "/", { method: "POST", headers: { "content-type": FORM, "content-length": String(Buffer.byteLength(body)), ...SAME }, body });
  assert.equal(response.status, 303, response.text);
  const slug = new URL(response.headers.location, HOME).pathname.split("/").pop();
  const cookie = (response.headers["set-cookie"] ?? []).map((value) => value.split(";")[0]).join("; ");
  return { slug, cookie, host: `${slug}.${BASE}` };
}

function query(sql) {
  const run = spawnSync(wrangler, ["d1", "execute", "zerotolive-hosting", "--local", "--persist-to", data, "--json", "--command", sql], { cwd: root, env, encoding: "utf8", maxBuffer: 1 << 26 });
  assert.equal(run.status, 0, run.stderr + run.stdout);
  return JSON.parse(run.stdout.slice(run.stdout.indexOf("[")))[0].results;
}
const quote = (value) => `'${value.replace(/'/g, "''")}'`;
// 一個網站在資料庫裡的樣子。
function state(slug) {
  const [site] = query(`SELECT live_version AS live, prev_version AS prev FROM sites WHERE slug = ${quote(slug)}`);
  const versions = query(`SELECT version, content, created_at FROM site_versions WHERE slug = ${quote(slug)} ORDER BY version`);
  const [draft] = query(`SELECT content, base_version, salt, token_hash, updated_at FROM drafts WHERE slug = ${quote(slug)}`);
  const rows = query(`SELECT id, size FROM photos WHERE slug = ${quote(slug)} ORDER BY id`);
  const raw = versions.find((row) => row.version === site.live).content;
  return { ...site, versions, raw, content: JSON.parse(raw), draft: draft ? { ...draft, json: JSON.parse(draft.content) } : null, photos: rows.map((row) => row.id), rows };
}
// 不經過後台，直接把內容寫成新的一版並公開（上一版不動）。
function force(slug, content) {
  query(
    `INSERT INTO site_versions (slug, version, content, created_at) SELECT ${quote(slug)}, MAX(version) + 1, ${quote(JSON.stringify(content))}, ${Date.now()} FROM site_versions WHERE slug = ${quote(slug)}; ` +
      `UPDATE sites SET live_version = (SELECT MAX(version) FROM site_versions WHERE slug = ${quote(slug)}) WHERE slug = ${quote(slug)}`,
  );
}

const unescape = (value) => value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const escape = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
// 照瀏覽器的規則把修改表單讀成要送出的欄位：文字與隱藏欄位、勾起來的才算、下拉選單送選中的那個、多行文字的換行是 CRLF。
function formFields(html, action) {
  const form = new RegExp(`<form method="post" action="${action}">([\\s\\S]*?)</form>`).exec(html);
  assert.ok(form, `找不到表單 ${action}`);
  const fields = new URLSearchParams();
  for (const match of form[1].matchAll(/<input\b[^>]*>|<textarea\b([^>]*)>([\s\S]*?)<\/textarea>|<select\b([^>]*)>([\s\S]*?)<\/select>/g)) {
    const [tag, textarea, text, select, options] = match;
    if (textarea !== undefined) fields.append(attribute(`<x ${textarea}>`, "name"), unescape(text).replace(/\n/g, "\r\n"));
    else if (select !== undefined) {
      const all = [...options.matchAll(/<option value="([^"]*)"( selected)?>/g)];
      fields.append(attribute(`<x ${select}>`, "name"), unescape((all.find((option) => option[2]) ?? all[0])[1]));
    } else {
      const type = attribute(tag, "type") ?? "text";
      if ((type === "checkbox" || type === "radio") && !/\schecked(?=[\s>])/.test(tag)) continue;
      fields.append(attribute(tag, "name"), unescape(attribute(tag, "value") ?? ""));
    }
  }
  return fields;
}

const get = (site, path, { cookie = site.cookie } = {}) => send(BASE, path, { headers: cookie ? { cookie } : {} });
function post(site, path, fields = {}, { cookie = site.cookie, from = SAME, type = FORM } = {}) {
  const body = (fields instanceof URLSearchParams ? fields : new URLSearchParams(fields)).toString();
  return send(BASE, path, { method: "POST", headers: { "content-type": type, "content-length": String(Buffer.byteLength(body)), ...(cookie ? { cookie } : {}), ...from }, body });
}
// 打開修改表單，改幾個欄位（change 拿到的是 URLSearchParams），送出。
async function edit(site, change = () => {}) {
  const page = await get(site, `/edit/${site.slug}`);
  assert.equal(page.status, 200, page.text);
  const fields = formFields(page.text, `/edit/${site.slug}`);
  change(fields);
  return post(site, `/edit/${site.slug}`, fields);
}
const alert = (response) => /<p class="error" role="alert">([^<]*)<\/p>/.exec(response.text)?.[1];
// 錯誤清單：每一行是連到那個欄位的連結。problems() 只拿文字，problemLinks() 連同要跳到哪裡。
const problemLinks = (response) => [.../<div class="problems" role="alert">[\s\S]*?<\/div>/.exec(response.text)?.[0].matchAll(/<li><a href="#([^"]*)">([^<]*)<\/a><\/li>/g) ?? []].map((match) => [match[1], unescape(match[2])]);
const problems = (response) => problemLinks(response).map(([, message]) => message);
// 做完一件事之後那句話的代號：在只顯示一次的 Cookie 裡，不在網址上。
const flashCookies = (response) => (response.headers["set-cookie"] ?? []).filter((value) => value.startsWith("__Host-flash-"));
const flashOf = (response) => flashCookies(response).map((value) => /^[^=]+=([^;]*);/.exec(value)[1])[0] ?? "";
// 轉回完成頁，而且帶著那個代號。
const went = (response, site, did) => assert.deepEqual([response.status, response.headers.location, flashOf(response)], [303, `/done/${site.slug}`, did], response.text);
// 像瀏覽器一樣帶著剛拿到的 Cookie 跟著轉過去。
const follow = (site, response) => get(site, response.headers.location, { cookie: [site.cookie, ...flashCookies(response).map((value) => value.split(";")[0])].join("; ") });
// 放棄修改：先開「確定要放棄嗎？」，再送出那一頁的表單。沒有草稿時第一步就轉回完成頁。
const discard = async (site) => {
  const page = await get(site, `/edit/${site.slug}/discard`);
  if (page.status !== 200) return page;
  return post(site, `/edit/${site.slug}/discard`, formFields(page.text, `/edit/${site.slug}/discard`));
};
const changes = (html) => [.../<div class="changes">[\s\S]*?<\/div>/.exec(html)?.[0].matchAll(/<li>([^<]*)<\/li>/g) ?? []].map((match) => unescape(match[1]));
// 預覽的網址（後台轉過去的那一個）。
async function previewUrl(site) {
  const response = await get(site, `/edit/${site.slug}/preview`);
  assert.equal(response.status, 303, response.text);
  const url = new URL(response.headers.location);
  assert.equal(url.host, site.host);
  assert.match(url.pathname, /^\/_z\/preview\/[0-9a-f]{64}$/);
  return url.pathname;
}
const publish = async (site) => {
  const review = await get(site, `/edit/${site.slug}/review`);
  assert.equal(review.status, 200);
  return post(site, `/edit/${site.slug}/publish`, formFields(review.text, `/edit/${site.slug}/publish`));
};
const restore = async (site) => {
  const done = await get(site, `/done/${site.slug}`);
  return post(site, `/edit/${site.slug}/restore`, formFields(done.text, `/edit/${site.slug}/restore`));
};

function upload(site, slot, bytes) {
  const boundary = `----test${randomBytes(12).toString("hex")}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="slot"\r\n\r\n${slot}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return send(BASE, `/done/${site.slug}/photo`, { method: "POST", headers: { "content-type": `multipart/form-data; boundary=${boundary}`, "content-length": String(body.length), cookie: site.cookie, ...SAME }, body });
}
const removePhoto = (site, slot) => post(site, `/done/${site.slug}/photo/remove`, { slot });
const srcs = (html) => [...html.matchAll(/<img src="([^"]*)"/g)].map((match) => match[1]);
// 頁面上的每一張圖都拿得到（沒有破圖）。
async function noBrokenImages(site, html) {
  for (const src of srcs(html)) assert.equal((await send(site.host, src)).status, 200, src);
}
const idOf = (ref) => /^upload:([0-9a-f]{32})$/.exec(ref)?.[1];

const MAKE_PHOTO = String.raw`
import sys
from PIL import Image
image = Image.new("RGB", (320, 240))
pixels = image.load()
for y in range(240):
    for x in range(320):
        pixels[x, y] = (x * 255 // 320, y * 255 // 240, (x * 5 + y * 3 + int(sys.argv[2])) % 256)
image.save(sys.argv[1], "JPEG", quality=80)
`;

// 每個欄位都填到滿、帶著會被 escape 的字的內容：表單原樣送回來，一個字都不能變。
const rich = (template) =>
  normalize({
    template,
    palette: TEMPLATES[template].palettes[1],
    name: `測試 & <b>"店"</b> 'x'`,
    tagline: "一句話 🙂 & <i>介紹</i>",
    hero: { eyebrow: "小字 > 大字", headline: ["第一行", "第二行 & 更多", "第三行"], lead: "引言 with <tags> & \"quotes\"" },
    features: { eyebrow: "特色小字", title: "特色標題", lead: "特色說明", list: [1, 2, 3].map((n) => ({ title: `特色 ${n}`, text: `特色說明 ${n} & <x>` })) },
    items: {
      eyebrow: "品項小字",
      title: "品項標題",
      lead: "品項說明",
      list: ["cup", "bun", "", "leaf", "star", "tool"].map((icon, n) => ({ name: `品項 ${n + 1}`, icon, note: n % 2 ? "" : `補充 ${n}`, text: n === 2 ? "" : `說明 ${n} "引號"`, tags: [`標籤${n}`, "a&b", "三"].slice(0, n % 4) })),
    },
    story: { eyebrow: "故事小字", title: "故事標題", quote: ["金句一", "金句 & 二", "金句三"], text: "第一段第一行\n第一段第二行\n\n第二段 <b>不是標籤</b>" },
    // 項目有清單裡的（聯絡方式、電話）也有自己寫的（含會被 escape 的字、剛好叫 custom 的）。
    info: [1, 2, 3, 4, 5, 6].map((n) => ({ label: n === 1 ? "聯絡方式" : n === 2 ? "電話" : n === 3 ? "custom" : n === 4 ? `<b>&"'` : `項目${n}`, value: n === 1 ? "IG：@alley.coffee" : n === 2 ? "0912-345-678" : `內容 ${n} & 'x'` })),
    contact: { title: "聯絡標題", text: "聯絡說明" },
    missing: ["電話", "營業時間"],
  });

before(async () => {
  data = mkdtempSync(join(tmpdir(), "hosting-edit-"));
  const tool = join(data, "make.py");
  writeFileSync(tool, MAKE_PHOTO);
  for (const [name, seed] of [["a", "1"], ["b", "77"], ["c", "150"]]) {
    const path = join(data, `${name}.jpg`);
    const run = spawnSync("python3", ["-I", tool, path, seed], { encoding: "utf8" });
    assert.equal(run.status, 0, `需要 python3 與 Pillow 才能產生測試用的照片：${run.stderr || run.error}`);
    photos[name] = readFileSync(path);
  }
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

describe("修改表單：原樣送回來，內容一個字都不變", () => {
  for (const template of ["food", "service", "portfolio"]) {
    it(`${TEMPLATES[template].label}：剛生成的網站，打開表單直接存 → 沒有草稿、沒有新版本`, async () => {
      const site = await create(PROMPTS[template], { contact: "0912-345-678", address: "台南市中西區", hours: "週二到週日 10:00–18:00" });
      const start = state(site.slug);
      assert.equal(start.content.template, template);
      const response = await edit(site);
      assert.equal(response.status, 303, response.text);
      went(response, site, "same");
      const now = state(site.slug);
      assert.deepEqual([now.live, now.versions.length, now.draft, now.raw], [start.live, 1, null, start.raw]);
      assert.ok((await follow(site, response)).text.includes(DID.same));
    });

    it(`${TEMPLATES[template].label}：每個欄位都填滿的內容（含 & < > " ' 與表情符號），表單 → normalize() 完全一樣`, async () => {
      const site = await create(PROMPTS[template]);
      const content = rich(template);
      assert.ok(content);
      assert.deepEqual([content.items.list.length, content.features.list.length, content.info.length, content.story.quote.length], [6, 3, 6, 3]);
      force(site.slug, content);
      const page = await get(site, `/edit/${site.slug}`);
      const fields = formFields(page.text, `/edit/${site.slug}`);
      // 表單 → 內容：和 parseFields() 直接算的一樣，再過 normalize() 還是原本那一份。
      const parsed = parseFields(fields, content);
      assert.deepEqual(parsed.errors, {});
      assert.equal(parsed.cleaned, false);
      assert.deepEqual(normalize(parsed.content), content);
      const response = await post(site, `/edit/${site.slug}`, fields);
      went(response, site, "same");
      assert.equal(state(site.slug).draft, null);
      // 只動一個字就會有草稿，而且其他欄位一個字都沒變。
      const changed = await edit(site, (form) => form.set("tagline", "換一句"));
      assert.equal(changed.headers.location, `/edit/${site.slug}/review`);
      assert.deepEqual(state(site.slug).draft.json, { ...content, tagline: "換一句" });
    });
  }

  it("toFields() 與 parseFields()：空的格子、順序、照片跟著品項走", () => {
    const content = rich("food");
    content.items.list[1].photo = `upload:${"a".repeat(32)}`;
    content.items.list[4].photo = `upload:${"b".repeat(32)}`;
    const fields = toFields(content);
    assert.equal(Object.keys(fields).some((name) => /photo|upload|src/.test(name)), false);
    assert.equal(Object.values(fields).some((value) => value.includes("upload:")), false);
    const form = (change) => new URLSearchParams({ ...fields, ...change });
    const names = (change) => parseFields(form(change), content).content.items.list.map((item) => item.name);
    // 只改一格的「排在第幾個」，那一項就落在那個位置。
    assert.deepEqual(names({ "items.4.order": "1" }), ["品項 5", "品項 1", "品項 2", "品項 3", "品項 4", "品項 6"]);
    assert.deepEqual(names({ "items.0.order": "3" }), ["品項 2", "品項 3", "品項 1", "品項 4", "品項 5", "品項 6"]);
    assert.deepEqual(names({ "items.0.order": "6" }), ["品項 2", "品項 3", "品項 4", "品項 5", "品項 6", "品項 1"]);
    assert.deepEqual(names({ "items.2.remove": "1" }), ["品項 1", "品項 2", "品項 4", "品項 5", "品項 6"]);
    assert.deepEqual(names({ "items.0.order": "x", "items.1.order": "0", "items.2.order": "7", "items.3.order": "22" }), ["品項 1", "品項 2", "品項 3", "品項 4", "品項 5", "品項 6"]);
    // 照片跟著原本那一項，不看表單送了什麼。
    const moved = parseFields(form({ "items.4.order": "1", "items.0.photo": `upload:${"c".repeat(32)}`, "photos.hero": `upload:${"c".repeat(32)}` }), content).content;
    assert.deepEqual(moved.items.list.map((item) => item.photo), [`upload:${"b".repeat(32)}`, "", `upload:${"a".repeat(32)}`, "", "", ""]);
    assert.deepEqual(moved.photos, content.photos);
    // 圖示、配色只能從清單選（別的風格的配色不算）；版型不能換。
    const picked = parseFields(form({ "items.0.icon": "<svg>", "items.1.icon": "star", palette: "ember", template: "portfolio" }), content).content;
    assert.deepEqual([picked.items.list[0].icon, picked.items.list[1].icon, picked.palette, picked.template], ["", "star", content.palette, "food"]);
  });

  it("describeChanges()：一樣的內容沒有差別；改了什麼用白話列出來", () => {
    const before = rich("food");
    assert.deepEqual(describeChanges(before, structuredClone(before)), []);
    const after = structuredClone(before);
    after.name = "新的名字";
    after.palette = palettesOf(before)[2];
    after.hero.headline = ["只剩一行"];
    after.items.list = [after.items.list[1], { ...after.items.list[0], text: "新的說明" }, after.items.list[2], { ...after.items.list[3], name: "改名了" }, after.items.list[5], { name: "新品項", icon: "", note: "", text: "", tags: [], photo: "" }];
    after.info = after.info.slice(1);
    after.missing = ["電話"];
    const lines = Object.fromEntries(describeChanges(before, normalize(after)).map((group) => [group.title, group.lines]));
    assert.deepEqual(lines["基本資料"], [`名稱從「測試 & <b>"店"</b> 'x'」改成「新的名字」`, `配色從「${PALETTES[before.palette]}」改成「${PALETTES[after.palette]}」`]);
    assert.deepEqual(lines["第一個畫面"], ["主標題從「第一行／第二行 & 更多／第三行」改成「只剩一行」"]);
    assert.ok(lines["品項"].includes("拿掉了「品項 5」"));
    assert.ok(lines["品項"].includes("加了「新品項」"));
    // 新加的那一項寫了什麼也列出來；很長的切短。
    const more = structuredClone(before);
    more.features.list.pop();
    more.info.pop();
    more.items.list.pop();
    const grown = structuredClone(more);
    grown.features.list.push({ title: "新特色", text: "特".repeat(60) });
    grown.items.list.push({ name: "新品", icon: "", note: "補充 <i>", text: "說明", tags: ["甲", "乙"], photo: "" });
    grown.info.push({ label: "電話", value: "0912-345-678 <b>&" });
    const added = Object.fromEntries(describeChanges(more, grown).map((group) => [group.title, group.lines]));
    assert.deepEqual(added["特色"], [`加了「新特色」：${"特".repeat(48)}…`]);
    assert.deepEqual(added["品項"], ["加了「新品」：補充 <i>／說明／甲、乙"]);
    assert.deepEqual(added["來店資訊"], ["加了「電話」：0912-345-678 <b>&"]);
    assert.ok(lines["品項"].includes("「品項 4」的名稱改成「改名了」"));
    assert.ok(lines["品項"].includes(`「品項 1」的說明從「說明 0 "引號"」改成「新的說明」`));
    assert.ok(lines["品項"].includes("順序換了，現在是：品項 2、品項 1、品項 3、改名了、品項 6、新品項"));
    assert.deepEqual(lines["來店資訊"], ["拿掉了「聯絡方式」"]);
    assert.deepEqual(lines["提醒清單"], ["不再提醒「營業時間」"]);
    // 拿掉有照片的品項時，老實說照片也會跟著拿掉。
    const withPhoto = structuredClone(before);
    withPhoto.items.list[5].photo = `upload:${"a".repeat(32)}`;
    const gone = structuredClone(withPhoto);
    gone.items.list.pop();
    assert.deepEqual(describeChanges(withPhoto, gone)[0].lines, ["拿掉了「品項 6」（它的照片也會一起從網站上拿掉）"]);
  });

  it("when()：台灣時間", () => {
    assert.equal(when(Date.UTC(2026, 11, 26, 6, 3)), "2026 年 12 月 26 日 14:03");
    assert.equal(when(Date.UTC(2026, 11, 31, 16, 0)), "2027 年 1 月 1 日 00:00");
  });
});

describe("修改 → 草稿 → 預覽 → 發布", () => {
  let site;
  let start;
  let publicBefore;
  let token;
  // 換成同一種風格的另一種配色。
  let palette;
  let current;
  before(async () => {
    site = await create(PROMPTS.food, { contact: "IG：@alleycoffee" });
    start = state(site.slug);
    current = lookChoices(start.content).find((choice) => choice.now);
    palette = current.palettes[1];
    publicBefore = (await send(site.host)).text;
  });

  it("完成頁（建立者）有「修改網站內容」；別人沒有。表單頁不留快取、沒有腳本", async () => {
    const owner = await get(site, `/done/${site.slug}`);
    assert.ok(owner.text.includes(`<a class="button" href="/edit/${site.slug}">修改網站內容</a>`));
    assert.doesNotMatch(owner.text, /回到上一版<\/button>|\/restore/);
    const guest = await get(site, `/done/${site.slug}`, { cookie: "" });
    assert.doesNotMatch(guest.text, /\/edit\/|修改網站|回到上一版|<form/);
    const page = await get(site, `/edit/${site.slug}`);
    assert.equal(page.status, 200);
    assert.equal(page.headers["cache-control"], "no-store");
    assert.equal(page.headers["referrer-policy"], "same-origin");
    assert.doesNotMatch(page.headers["content-security-policy"], /script-src|unsafe/);
    assert.match(page.headers["content-security-policy"], /^default-src 'none'; .*form-action 'self'/);
    assert.doesNotMatch(page.text, /<script|\son[a-z]+=|javascript:|\sstyle=/i);
    // 表單沒有任何照片或版型的欄位；風格只有這個版型的幾種，配色是這些風格各自的。
    const names = [...formFields(page.text, `/edit/${site.slug}`).keys()];
    assert.equal(names.some((name) => /photo|template|src|html|css/.test(name)), false);
    const choices = lookChoices(start.content);
    assert.deepEqual([...page.text.matchAll(/name="look" value="([a-z.]+)"/g)].map((match) => match[1]), choices.map((choice) => choice.key));
    for (const choice of choices) assert.deepEqual([...page.text.matchAll(new RegExp(`name="palette\\.${choice.slot}" value="([a-z]+)"`, "g"))].map((match) => match[1]), choice.palettes);
    assert.ok(!page.text.includes('name="style"') && !page.text.includes('name="palette"'));
    assert.equal(page.text.includes("upload:") || page.text.includes("stock:"), false);
    // 每個文字欄位都寫了上限。
    assert.ok(page.text.includes(`name="name" maxlength="${LIMITS.name}"`));
    assert.ok(page.text.includes(`name="story.text" maxlength="${LIMITS.story.text}"`));
  });

  it("存起來：變成草稿，公開的網站一個字都沒變；轉到「這次改了什麼」", async () => {
    const response = await edit(site, (form) => {
      form.set("name", "小巷咖啡館");
      form.set(`palette.${current.slot}`, palette);
      form.set("hero.headline.0", "巷子裡的 <b>咖啡</b>");
      form.set("items.0.order", "2");
      form.set("items.3.name", "可頌");
      form.set("items.3.text", "週末才有");
      form.set("info.5.label", "地址");
      form.set("info.5.value", "台南市中西區");
      form.set("missing.0.drop", "1");
    });
    assert.equal(response.status, 303, response.text);
    assert.equal(response.headers.location, `/edit/${site.slug}/review`);
    assert.equal(response.headers["cache-control"], "no-store");
    const now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions.length, now.raw], [1, null, 1, start.raw]);
    assert.equal((await send(site.host)).text, publicBefore);
    const draft = now.draft.json;
    assert.deepEqual(normalize(draft), draft);
    assert.equal(now.draft.base_version, 1);
    assert.match(now.draft.token_hash, /^[0-9a-f]{64}$/);
    assert.deepEqual([draft.name, draft.palette, draft.template, draft.hero.headline[0]], ["小巷咖啡館", palette, "food", "巷子裡的 <b>咖啡</b>"]);
    assert.deepEqual(draft.items.list.map((item) => item.name), [start.content.items.list[1].name, start.content.items.list[0].name, start.content.items.list[2].name, "可頌"]);
    assert.deepEqual(draft.info.at(-1), { label: "地址", value: "台南市中西區" });
    assert.deepEqual(draft.photos, start.content.photos);
    assert.deepEqual(draft.missing, start.content.missing.slice(1));
  });

  it("「這次改了什麼」：一項一項用白話列出來，客戶的字只是文字；有看預覽、發布、繼續修改、放棄", async () => {
    const review = await get(site, `/edit/${site.slug}/review`);
    assert.equal(review.status, 200);
    assert.equal(review.headers["cache-control"], "no-store");
    assert.equal(review.headers["referrer-policy"], "same-origin");
    assert.doesNotMatch(review.headers["content-security-policy"], /script-src/);
    assert.doesNotMatch(review.text, /<script|<b>/i);
    assert.ok(review.text.includes("<h1>修改存好了，還沒發布</h1>"));
    const lines = changes(review.text);
    for (const line of [
      `名稱從「${start.content.name}」改成「小巷咖啡館」`,
      `配色從「${PALETTES[start.content.palette]}」改成「${PALETTES[palette]}」`,
      "加了「可頌」：週末才有",
      "加了「地址」：台南市中西區",
      `不再提醒「${start.content.missing[0]}」`,
    ]) assert.ok(lines.includes(line), `${line}\n${lines.join("\n")}`);
    assert.ok(lines.some((line) => line.startsWith("主標題從") && line.endsWith("巷子裡的 <b>咖啡</b>／" + start.content.hero.headline.slice(1).join("／") + "」")), lines.join("\n"));
    assert.ok(lines.some((line) => line.startsWith("順序換了，現在是：")), lines.join("\n"));
    assert.ok(review.text.includes(`<a class="button" href="/edit/${site.slug}/preview">看預覽</a>`));
    assert.ok(review.text.includes(`<form method="post" action="/edit/${site.slug}/publish">`));
    // 放棄不是一按就丟：連到「確定要放棄嗎？」那一頁。
    assert.ok(review.text.includes(`<a class="quiet" href="/edit/${site.slug}/discard">放棄修改</a>`));
    assert.ok(!review.text.includes(`action="/edit/${site.slug}/discard"`));
    assert.ok(review.text.includes(`href="/edit/${site.slug}">繼續修改</a>`));
    // 完成頁也說有一份還沒發布的修改；照片先不能動，也就不載入腳本。
    const done = await get(site, `/done/${site.slug}`);
    assert.ok(done.text.includes("你有一份還沒發布的修改"));
    assert.ok(done.text.includes(`href="/edit/${site.slug}/review"`));
    assert.doesNotMatch(done.text, /<script|data-photo-form|photo\/remove|\/restore/);
    assert.doesNotMatch(done.headers["content-security-policy"], /script-src/);
    assert.ok(done.text.includes("先把它發布或放棄，再來放照片或拿掉照片"));
    // 別人看完成頁，完全不知道有草稿。
    assert.doesNotMatch((await get(site, `/done/${site.slug}`, { cookie: "" })).text, /還沒發布|修改/);
  });

  it("預覽在客戶的網域、猜不到的網址上：和公開的網站同一套版面，多一條「預覽，還沒發布」；不留快取、不給搜尋引擎", async () => {
    const path = await previewUrl(site);
    token = path.split("/").pop();
    // 同一份草稿每次都是同一個網址（看預覽不改資料）。
    assert.equal(await previewUrl(site), path);
    const preview = await send(site.host, path);
    assert.equal(preview.status, 200);
    assert.equal(preview.headers["cache-control"], "no-store");
    assert.equal(preview.headers["x-robots-tag"], "noindex, nofollow");
    assert.equal(preview.headers["referrer-policy"], "no-referrer");
    assert.equal(preview.headers["content-security-policy"], (await send(site.host)).headers["content-security-policy"]);
    assert.doesNotMatch(preview.headers["content-security-policy"], /script-src|unsafe/);
    assert.ok(preview.text.includes('<meta name="robots" content="noindex, nofollow">'));
    assert.doesNotMatch(preview.text, /<script|<form|<input|<button|\son[a-z]+=|\sstyle=/i);
    assert.ok(preview.text.includes("<strong>預覽，還沒發布</strong>"));
    assert.ok(preview.text.includes(`<a href="${HOME}/edit/${site.slug}/review">回去發布或繼續修改</a>`));
    // 內容是草稿的：新的名稱、配色、品項；客戶寫的 <b> 只是文字。
    assert.ok(preview.text.includes(`<div class="site t-food p-${palette} ty-${start.content.look.type} ph-${start.content.look.photo} d-${start.content.look.detail}">`));
    assert.ok(preview.text.includes("小巷咖啡館") && preview.text.includes("可頌") && preview.text.includes("台南市中西區"));
    assert.ok(preview.text.includes("巷子裡的 &lt;b&gt;咖啡&lt;/b&gt;"));
    assert.ok(!preview.text.includes("<b>"));
    // 除了那一條，和「把草稿當成公開內容」畫出來的一模一樣。
    assert.ok(preview.text.includes(siteBody(state(site.slug).draft.json, HOME)));
    // 公開的網站還是原本的。
    assert.equal((await send(site.host)).text, publicBefore);
    assert.ok(!publicBefore.includes("預覽"));
  });

  it("預覽的網址：鑰匙差一個字、別的網站的鑰匙、後台的網域、不是 GET，都拿不到", async () => {
    const other = await create(PROMPTS.service);
    assert.equal((await edit(other, (form) => form.set("name", "別人的草稿"))).status, 303);
    const theirs = (await previewUrl(other)).split("/").pop();
    assert.notEqual(theirs, token);
    const flipped = (token[0] === "0" ? "1" : "0") + token.slice(1);
    // 長得像預覽網址、但鑰匙不對的：一律是同一頁「這個預覽已經過期了」（404），不說是哪一種、沒有任何網站的內容。
    const gone = await send(site.host, `/_z/preview/${"0".repeat(64)}`);
    assert.equal(gone.status, 404);
    assert.ok(gone.text.includes("<h1>這個預覽已經過期了</h1>"));
    assert.ok(gone.text.includes("請回到完成頁，從「修改網站」再開一次預覽。你的網站沒有受影響。"));
    assert.ok(gone.text.includes(`<a class="button" href="${HOME}/done/${site.slug}">回到完成頁</a>`));
    assert.deepEqual([gone.headers["cache-control"], gone.headers["x-robots-tag"], gone.headers["referrer-policy"]], ["no-store", "noindex, nofollow", "no-referrer"]);
    assert.ok(gone.text.includes('<meta name="robots" content="noindex, nofollow">'));
    assert.doesNotMatch(gone.headers["content-security-policy"], /script-src|unsafe/);
    assert.doesNotMatch(gone.text, /<script|<form|<img|小巷咖啡/);
    for (const key of [flipped, theirs, state(site.slug).draft.token_hash, state(site.slug).draft.salt]) {
      const response = await send(site.host, `/_z/preview/${key}`, { headers: { cookie: site.cookie } });
      assert.deepEqual([response.status, response.text], [404, gone.text], key);
    }
    // 別的網站、根本沒有的網站也是那一頁（只差連回去的網址是它自己的名稱），看不出那個網站有沒有草稿。
    const elsewhere = await send(other.host, `/_z/preview/${token}`);
    assert.deepEqual([elsewhere.status, elsewhere.text], [404, gone.text.replaceAll(site.slug, other.slug)]);
    const nowhere = await send(`site-nothere1.${BASE}`, `/_z/preview/${token}`);
    assert.deepEqual([nowhere.status, nowhere.text], [404, gone.text.replaceAll(site.slug, "site-nothere1")]);
    // 寫法不對的網址、後台的網域：一般的「找不到」。
    for (const [host, path] of [
      [site.host, `/_z/preview/${token.toUpperCase()}`],
      [site.host, `/_z/preview/${token.slice(1)}`],
      [site.host, `/_z/preview/${token}/`],
      [site.host, `/_z/preview/`],
      [BASE, `/_z/preview/${token}`],
      [`x.${site.host}`, `/_z/preview/${token}`],
    ]) {
      const response = await send(host, path, { headers: { cookie: site.cookie } });
      assert.equal(response.status, 404, `${host}${path}`);
      assert.ok(response.text.includes("找不到這個網站"));
      assert.ok(!response.text.includes("小巷咖啡館"));
    }
    for (const method of ["POST", "PUT", "DELETE"]) assert.equal((await send(site.host, `/_z/preview/${token}`, { method, headers: SAME })).status, 405, method);
    // 資料庫裡沒有鑰匙本身，只有它的雜湊。
    assert.ok(!JSON.stringify(query(`SELECT * FROM drafts WHERE slug = ${quote(site.slug)}`)).includes(token));
    // 鑰匙 = HMAC-SHA256(認領密鑰, "preview:<名稱>:<salt>")：只有拿著 Cookie 的建立者算得出來。
    const secret = site.cookie.split("=")[1];
    assert.equal(token, await hmac(secret, `preview:${site.slug}:${state(site.slug).draft.salt}`));
    assert.equal(await hmac("key", "The quick brown fox jumps over the lazy dog"), "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
    // 不是建立者：後台不會告訴他預覽的網址。
    for (const cookie of ["", other.cookie]) assert.equal((await get(site, `/edit/${site.slug}/preview`, { cookie })).status, 403);
  });

  it(`預覽的網址 ${PREVIEW_HOURS} 小時後過期：變成「這個預覽已經過期了」；建立者從後台再開一次，拿到新的網址，舊的不會復活`, async () => {
    const before = state(site.slug).draft;
    const hours = (count) => Date.now() - count * 3600 * 1000;
    // 還沒到期：看得到。
    query(`UPDATE drafts SET preview_at = ${hours(PREVIEW_HOURS - 1)} WHERE slug = ${quote(site.slug)}`);
    assert.equal((await send(site.host, `/_z/preview/${token}`)).status, 200);
    assert.equal((await previewUrl(site)).split("/").pop(), token);
    // 過期了：頁面與照片都不送，和鑰匙不對的時候是同一頁。
    query(`UPDATE drafts SET preview_at = ${hours(PREVIEW_HOURS + 1)} WHERE slug = ${quote(site.slug)}`);
    const expired = await send(site.host, `/_z/preview/${token}`);
    assert.equal(expired.status, 404);
    assert.equal(expired.text, (await send(site.host, `/_z/preview/${"0".repeat(64)}`)).text);
    assert.ok(!expired.text.includes("小巷咖啡館"));
    assert.equal((await send(site.host, `/_z/preview/${token}/photo/${"0".repeat(32)}`)).status, 404);
    // 不是建立者叫不動「再開一次」。
    assert.equal((await get(site, `/edit/${site.slug}/preview`, { cookie: "" })).status, 403);
    assert.equal(state(site.slug).draft.salt, before.salt);
    // 建立者再開一次：新的 salt、新的鑰匙；草稿的內容與時間都沒動（發布的表單還對得上）。
    const fresh = (await previewUrl(site)).split("/").pop();
    assert.notEqual(fresh, token);
    const now = state(site.slug).draft;
    assert.notEqual(now.salt, before.salt);
    assert.deepEqual([now.content, now.updated_at, now.base_version], [before.content, before.updated_at, before.base_version]);
    assert.equal((await send(site.host, `/_z/preview/${fresh}`)).status, 200);
    assert.equal((await send(site.host, `/_z/preview/${token}`)).status, 404);
    // 沒過期的時候再按「看預覽」不會又換一把。
    assert.equal((await previewUrl(site)).split("/").pop(), fresh);
    token = fresh;
  });

  it("再存一次：舊的預覽網址失效，新的才看得到", async () => {
    assert.equal((await edit(site, (form) => form.set("tagline", "巷子裡的手沖咖啡"))).status, 303);
    assert.equal((await send(site.host, `/_z/preview/${token}`)).status, 404);
    const path = await previewUrl(site);
    assert.notEqual(path.split("/").pop(), token);
    token = path.split("/").pop();
    const preview = await send(site.host, path);
    assert.equal(preview.status, 200);
    // 前一次的修改還在（接著改），加上這一次的。
    assert.ok(preview.text.includes("小巷咖啡館") && preview.text.includes("巷子裡的手沖咖啡"));
    assert.equal(state(site.slug).versions.length, 1);
  });

  it("發布：網站換成草稿的內容，草稿不見了，預覽網址跟著失效；原本那一版變成「上一版」", async () => {
    const draft = state(site.slug).draft.json;
    const response = await publish(site);
    assert.equal(response.status, 303, response.text);
    went(response, site, "published");
    const now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions.map((row) => row.version), now.draft], [2, 1, [1, 2], null]);
    assert.deepEqual(now.content, draft);
    assert.equal(now.versions[0].content, start.raw);
    const html = (await send(site.host)).text;
    assert.ok(html.includes("小巷咖啡館") && html.includes("可頌") && html.includes(`p-${palette}`));
    assert.ok(!html.includes("預覽"));
    assert.equal((await send(site.host, `/_z/preview/${token}`)).status, 404);
    // 「發布了」那句話的代號在只顯示一次的 Cookie 裡：__Host-、HttpOnly、Secure、SameSite=Lax、很快過期。
    assert.deepEqual(flashCookies(response), [`__Host-flash-${site.slug}=published; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${FLASH_SECONDS}`]);
    const done = await follow(site, response);
    assert.ok(done.text.includes(`<p class="notice did" role="status">${DID.published}</p>`));
    assert.ok(done.text.includes("data-photo-form"));
    // 那句話在網址上面（手機上一打開就看得到）。
    assert.ok(done.text.indexOf(DID.published) < done.text.indexOf('<a class="address"'));
    // 讀到就清掉：回應裡把 Cookie 設成過期；不帶 Cookie 再開一次，那句話就沒有了。
    assert.deepEqual(done.headers["set-cookie"], [`__Host-flash-${site.slug}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`]);
    const again = await get(site, `/done/${site.slug}`);
    assert.doesNotMatch(again.text, /class="notice did"/);
    assert.equal(again.headers["set-cookie"], undefined);
    // 那句話只給建立者看（別人就算帶著那個 Cookie 也沒有）；網址上寫什麼都不會出現在頁面上。
    const flash = `__Host-flash-${site.slug}=published`;
    assert.ok(!(await get(site, `/done/${site.slug}`, { cookie: flash })).text.includes(DID.published));
    for (const path of [`/done/${site.slug}?did=published`, `/done/${site.slug}?did=<b>x</b>`, `/done/${site.slug}?note=cleaned`]) {
      assert.doesNotMatch((await get(site, path)).text, /<b>x|class="notice did"/, path);
    }
    // Cookie 裡只認寫死的那幾個代號，其他的當作沒有（一樣清掉）；別的網站的 Cookie 不算。
    for (const value of ["x", "<b>", "cleaned", "PUBLISHED", "published%20", "__proto__", "constructor", ""]) {
      const page = await get(site, `/done/${site.slug}`, { cookie: `${site.cookie}; __Host-flash-${site.slug}=${value}` });
      assert.doesNotMatch(page.text, /class="notice did"|<b>/, value);
      assert.deepEqual(page.headers["set-cookie"], [clearFlash(site.slug)], value);
    }
    assert.doesNotMatch((await get(site, `/done/${site.slug}`, { cookie: `${site.cookie}; __Host-flash-site-other123=published; flash-${site.slug}=published` })).text, /class="notice did"/);
    const fake = (cookie) => ({ headers: new Headers({ cookie }) });
    assert.deepEqual(
      ["published", "discarded", "restored", "same", "x", "__proto__", "constructor", ""].map((value) => readFlash(fake(`__Host-flash-s=${value}`), "s", Object.keys(DID))),
      ["published", "discarded", "restored", "same", "", "", "", ""],
    );
    assert.equal(flashCookie("s", "same"), `__Host-flash-s=same; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${FLASH_SECONDS}`);
    assert.ok(FLASH_SECONDS <= 120);
    // 沒有草稿了：review、preview、再發布一次，都只是回完成頁，不會多一版。
    for (const path of ["review", "preview"]) assert.equal((await get(site, `/edit/${site.slug}/${path}`)).headers.location, `/done/${site.slug}`);
    assert.equal((await post(site, `/edit/${site.slug}/publish`, { at: "1" })).headers.location, `/done/${site.slug}`);
    assert.equal(state(site.slug).live, 2);
  });

  it("回到上一版：一按就換回去，再按一次換回來；寫出上一版是什麼時候發布的", async () => {
    const before = state(site.slug);
    const done = await get(site, `/done/${site.slug}`);
    assert.ok(done.text.includes(`現在網站上的是 ${when(before.versions[1].created_at)} 發布的那一版。上一版是 ${when(before.versions[0].created_at)} 發布的`));
    assert.ok(done.text.includes('<button class="secondary" type="submit">回到上一版</button>'));
    assert.ok(done.text.includes(`<form method="post" action="/edit/${site.slug}/restore"><input type="hidden" name="live" value="2"><input type="hidden" name="prev" value="1">`));
    const fields = formFields(done.text, `/edit/${site.slug}/restore`);
    const response = await post(site, `/edit/${site.slug}/restore`, fields);
    assert.equal(response.status, 303, response.text);
    went(response, site, "restored");
    let now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions.length, now.raw], [1, 2, 2, start.raw]);
    assert.equal((await send(site.host)).text, publicBefore);
    // 同一顆按鈕再按一次（舊的分頁、連按兩下）：不會又換回去。
    const again = await post(site, `/edit/${site.slug}/restore`, fields);
    assert.equal(again.status, 409);
    assert.match(alert(again), /網站在你打開這一頁之後變過了/);
    assert.equal(state(site.slug).live, 1);
    // 新的頁面上的按鈕：換回剛剛離開的那一版，時間寫的是那一版發布的時間。
    // 而且照實寫成「換回剛才那一版」（公開的版號比另一版小 = 剛剛換回舊的），兩版的時間都寫出來。
    const page = await get(site, `/done/${site.slug}`);
    assert.ok(page.text.includes(`現在網站上的是 ${when(before.versions[0].created_at)} 發布的那一版。剛才那一版是 ${when(before.versions[1].created_at)} 發布的`));
    assert.ok(page.text.includes("<h3>換回剛才那一版</h3>") && page.text.includes('<button class="secondary" type="submit">換回剛才那一版</button>'));
    assert.ok(!page.text.includes("回到上一版</button>"));
    went((await restore(site)), site, "restored");
    now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions.length, now.raw], [2, 1, 2, before.raw]);
    assert.ok((await send(site.host)).text.includes("小巷咖啡館"));
    // 格式不對的不收。
    for (const bad of [{}, { live: "2" }, { live: "x", prev: "1" }, { live: "2", prev: "-1" }, { live: "2", prev: "1 OR 1=1" }]) {
      const refused = await post(site, `/edit/${site.slug}/restore`, bad);
      assert.equal(refused.status, 400, JSON.stringify(bad));
    }
    assert.equal(state(site.slug).live, 2);
  });

  it("放棄修改：草稿不見了，網站與版本都沒變，預覽網址失效", async () => {
    const before = state(site.slug);
    const live = (await send(site.host)).text;
    assert.equal((await edit(site, (form) => form.set("name", "不要了"))).status, 303);
    assert.equal((await send(site.host, await previewUrl(site))).status, 200);
    // 「放棄修改」先到一頁問清楚（GET，不改資料）；那一頁才有真的放棄的表單，還有一個回去的連結。
    const ask = await get(site, `/edit/${site.slug}/discard`);
    assert.equal(ask.status, 200);
    assert.ok(ask.text.includes("<h1>確定要放棄嗎？</h1>") && ask.text.includes("這次改的內容會全部不見，網站不會變。"));
    const at = state(site.slug).draft.updated_at;
    assert.ok(ask.text.includes(`<form method="post" action="/edit/${site.slug}/discard"><input type="hidden" name="at" value="${at}">`));
    assert.ok(ask.text.includes(`href="/edit/${site.slug}/review">不放棄，回去看改了什麼</a>`));
    assert.doesNotMatch(ask.text, /<script|不要了/);
    assert.ok(state(site.slug).draft);
    // 沒帶草稿的時間、格式不對：不放棄。
    for (const bad of [{}, { at: "x" }, { at: "-1" }, { at: `${at} OR 1=1` }]) {
      const refused = await post(site, `/edit/${site.slug}/discard`, bad);
      assert.equal(refused.status, 400, JSON.stringify(bad));
      assert.ok(refused.text.includes("<h1>確定要放棄嗎？</h1>"));
    }
    // 那一頁打開之後，別的分頁又存了一次：不放棄（丟掉的會是沒看過的那一份），說明原因，頁面換成最新的時間。
    assert.equal((await edit(site, (form) => form.set("name", "又改了一次"))).status, 303);
    const late = await post(site, `/edit/${site.slug}/discard`, { at: String(at) });
    assert.equal(late.status, 409);
    assert.match(alert(late), /在別的地方又存過一次，所以剛剛沒有放棄/);
    assert.equal(state(site.slug).draft.json.name, "又改了一次");
    assert.ok(late.text.includes(`name="at" value="${state(site.slug).draft.updated_at}"`));
    const path = await previewUrl(site);
    const response = await post(site, `/edit/${site.slug}/discard`, formFields(late.text, `/edit/${site.slug}/discard`));
    assert.equal(response.status, 303);
    went(response, site, "discarded");
    const now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions, now.draft], [before.live, before.prev, before.versions, null]);
    assert.equal((await send(site.host)).text, live);
    assert.equal((await send(site.host, path)).status, 404);
    assert.ok((await follow(site, response)).text.includes(DID.discarded));
    // 再放棄一次：沒有草稿，只是回完成頁。
    assert.equal((await discard(site)).headers.location, `/done/${site.slug}`);
    // 表單回到公開的內容。
    assert.equal(formFields((await get(site, `/edit/${site.slug}`)).text, `/edit/${site.slug}`).get("name"), "小巷咖啡館");
  });

  it("改回和公開的一模一樣：草稿自動不見", async () => {
    assert.equal((await edit(site, (form) => form.set("name", "暫時的名字"))).headers.location, `/edit/${site.slug}/review`);
    assert.ok(state(site.slug).draft);
    went((await edit(site, (form) => form.set("name", "小巷咖啡館"))), site, "same");
    assert.equal(state(site.slug).draft, null);
  });

  it("版本不會越積越多：不管發布幾次，只留公開的那一版與上一版，草稿最多一份", async () => {
    for (let round = 0; round < 4; round += 1) {
      assert.equal((await edit(site, (form) => form.set("tagline", `第 ${round} 次`))).status, 303);
      assert.equal((await edit(site, (form) => form.set("hero.lead", `第 ${round} 次的介紹`))).status, 303);
      assert.equal(query(`SELECT COUNT(*) AS count FROM drafts WHERE slug = ${quote(site.slug)}`)[0].count, 1);
      assert.equal((await publish(site)).status, 303);
      const now = state(site.slug);
      assert.deepEqual(now.versions.map((row) => row.version), [now.prev, now.live]);
      assert.equal(now.live, now.prev + 1);
      assert.equal(now.content.tagline, `第 ${round} 次`);
    }
    assert.equal((await restore(site)).status, 303);
    assert.equal((await edit(site, (form) => form.set("tagline", "回去之後再改"))).status, 303);
    assert.equal((await publish(site)).status, 303);
    const end = state(site.slug);
    assert.equal(end.versions.length, 2);
    // 版號只會往上加，不重複使用。
    assert.equal(end.live, Math.max(...end.versions.map((row) => row.version)));
    assert.ok(end.live > end.prev);
  });
});

describe("只有建立者、只接受後台自己送出", () => {
  let site;
  let other;
  let start;
  const unchanged = () => {
    const now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions, now.draft, now.photos], [start.live, start.prev, start.versions, start.draft, start.photos]);
  };
  const ROUTES = ["", "/publish", "/discard", "/restore"];
  before(async () => {
    site = await create(PROMPTS.food);
    other = await create(PROMPTS.service);
    // 先發布一次、再留一份草稿：每一個網址都有東西可以動。
    assert.equal((await edit(site, (form) => form.set("name", "第二版"))).status, 303);
    assert.equal((await publish(site)).status, 303);
    assert.equal((await edit(site, (form) => form.set("name", "草稿"))).status, 303);
    start = state(site.slug);
  });

  it("不是建立者：每一個網址都是同一頁 403，不管有沒有這個網站；不讀內容、不動資料", async () => {
    const secret = site.cookie.split("=")[1];
    const cookies = ["", `__Host-claim-${site.slug}=${"0".repeat(64)}`, other.cookie, `__Host-claim-${site.slug}=${other.cookie.split("=")[1]}`, `claim-${site.slug}=${secret}`, `__Host-claim-${site.slug}=${secret.toUpperCase()}`];
    const denied = await get(site, `/edit/${site.slug}`, { cookie: "" });
    assert.equal(denied.status, 403);
    assert.ok(denied.text.includes("<h1>不能在這裡修改</h1>"));
    assert.doesNotMatch(denied.text, /<form|<script|<input|草稿|第二版/);
    assert.equal(denied.headers["cache-control"], "no-store");
    for (const cookie of cookies) {
      for (const path of ["", "/review", "/preview", "/discard"]) {
        const response = await get(site, `/edit/${site.slug}${path}`, { cookie });
        assert.deepEqual([response.status, response.text, response.headers.location], [403, denied.text, undefined], `GET ${path} ${cookie}`);
      }
      for (const path of ROUTES) {
        const response = await post(site, `/edit/${site.slug}${path}`, { name: "搶走", at: String(start.draft.updated_at), live: String(start.live), prev: String(start.prev) }, { cookie });
        assert.deepEqual([response.status, response.text, response.headers.location], [403, denied.text, undefined], `POST ${path} ${cookie}`);
      }
    }
    // 拿自己的 Cookie 去改別人的網站、不存在的網站：一樣是那一頁。
    for (const slug of [other.slug, "site-nothere1"]) {
      assert.equal((await get(site, `/edit/${slug}`)).text, denied.text);
      assert.equal((await post(site, `/edit/${slug}/publish`, { at: "1" })).text, denied.text);
    }
    unchanged();
    assert.equal(state(other.slug).draft, null);
  });

  it("不是從後台自己的頁面送出（別的網站、客戶的子網域、沒有來源）：403，什麼都不動", async () => {
    for (const from of FOREIGN(site)) {
      for (const path of ROUTES) {
        const response = await post(site, `/edit/${site.slug}${path}`, { name: "代送", basis: "x", at: String(start.draft.updated_at), live: String(start.live), prev: String(start.prev) }, { from });
        assert.deepEqual([response.status, response.text], [403, ""], `${path} ${JSON.stringify(from)}`);
      }
    }
    unchanged();
  });

  it("網址與方法：只有寫好的那幾個；客戶的網域沒有任何修改的網址", async () => {
    for (const path of ["/publish", "/restore"]) assert.equal((await get(site, `/edit/${site.slug}${path}`)).status, 404, `GET ${path}`);
    for (const path of ["/review", "/preview"]) assert.equal((await post(site, `/edit/${site.slug}${path}`, {})).status, 404, `POST ${path}`);
    for (const path of [`/edit`, `/edit/`, `/edit/${site.slug}/`, `/edit/${site.slug}/x`, `/edit/${site.slug}/review/x`, `/edit/${site.slug.toUpperCase()}`, `/edit/..%2f${site.slug}`]) {
      assert.equal((await get(site, path)).status, 404, path);
    }
    for (const method of ["PUT", "DELETE", "PATCH"]) assert.equal((await send(BASE, `/edit/${site.slug}`, { method, headers: { cookie: site.cookie, ...SAME } })).status, 405, method);
    for (const path of ["", "/review", "/preview", "/publish", "/discard", "/restore"]) {
      assert.equal((await send(site.host, `/edit/${site.slug}${path}`, { headers: { cookie: site.cookie } })).status, 404, path);
      assert.equal((await send(site.host, `/edit/${site.slug}${path}`, { method: "POST", headers: { cookie: site.cookie, origin: `http://${site.host}`, "sec-fetch-site": "same-origin" } })).status, 404, path);
    }
    unchanged();
  });

  it("表單的大小與格式：太大、不是一般表單、沒寫長度，都不收", async () => {
    const page = await get(site, `/edit/${site.slug}`);
    const fields = formFields(page.text, `/edit/${site.slug}`);
    const big = new URLSearchParams(fields);
    big.set("junk", "x".repeat(EDIT_BODY_MAX));
    const refused = await post(site, `/edit/${site.slug}`, big);
    assert.equal(refused.status, 400);
    assert.match(alert(refused), /送出的內容太長或格式不對/);
    assert.ok(!refused.text.includes("xxxxxxxxxx"));
    for (const type of ["multipart/form-data; boundary=x", "application/json", "text/plain"]) {
      for (const path of ROUTES) assert.equal((await post(site, `/edit/${site.slug}${path}`, fields, { type })).status, 400, `${type} ${path}`);
    }
    const chunked = await send(BASE, `/edit/${site.slug}`, { method: "POST", headers: { "content-type": FORM, "transfer-encoding": "chunked", cookie: site.cookie, ...SAME }, body: fields.toString() });
    assert.equal(chunked.status, 400);
    // 發布、回到上一版的小表單還是原本的 16 KB。
    assert.equal((await post(site, `/edit/${site.slug}/publish`, { at: String(start.draft.updated_at), junk: "x".repeat(20_000) })).status, 400);
    unchanged();
    // 修改表單本身放得下每一欄都填滿的內容（比一般表單的上限大）。
    assert.ok(EDIT_BODY_MAX > 16 * 1024);
  });
});

describe("不合的內容會說清楚，不會默默改掉", () => {
  let site;
  before(async () => {
    site = await create(PROMPTS.food);
  });

  it("太長：說出是哪一欄、上限幾個字、現在幾個字；不存檔，剛剛打的字都還在", async () => {
    const long = "很".repeat(LIMITS.name + 3);
    const response = await edit(site, (form) => {
      form.set("name", long);
      form.set("tagline", "這一欄沒問題 <b>");
      form.set("items.1.text", "長".repeat(LIMITS.items.text + 1));
      form.set("hero.headline.1", "🙂".repeat(LIMITS.hero.line + 1));
    });
    assert.equal(response.status, 400);
    assert.deepEqual(problems(response), [
      `名稱最多 ${LIMITS.name} 個字，現在是 ${LIMITS.name + 3} 個字。請寫短一點。`,
      `主標題第 2 行最多 ${LIMITS.hero.line} 個字，現在是 ${LIMITS.hero.line + 1} 個字。請寫短一點。`,
      `「品項」第 2 項的說明最多 ${LIMITS.items.text} 個字，現在是 ${LIMITS.items.text + 1} 個字。請寫短一點。`,
    ]);
    assert.equal(state(site.slug).draft, null);
    const echoed = formFields(response.text, `/edit/${site.slug}`);
    assert.deepEqual([echoed.get("name"), echoed.get("tagline"), echoed.get("items.1.text")], [long, "這一欄沒問題 <b>", "長".repeat(LIMITS.items.text + 1)]);
    assert.ok(!response.text.includes("<b>"));
    // 有錯的那幾區自動打開，欄位旁邊也寫了原因。
    assert.equal(response.text.split('<span class="flag">有地方要改</span>').length - 1, 3);
    assert.ok(response.text.includes('aria-invalid="true"'));
    // 剛好在上限的可以存，而且一個字都沒被切掉。
    const exact = "剛".repeat(LIMITS.name);
    assert.equal((await edit(site, (form) => form.set("name", exact))).status, 303);
    assert.equal(state(site.slug).draft.json.name, exact);
    await discard(site);
  });

  it("少了一定要有的、一列只填一半：說清楚，不存檔", async () => {
    const cases = [
      [(form) => form.set("name", "   "), "名稱一定要寫。"],
      [(form) => [0, 1, 2].forEach((line) => form.set(`hero.headline.${line}`, "")), "主標題至少要寫一行。"],
      [(form) => form.set("items.0.name", ""), "「品項」第 1 項少了名稱。不要這一項，就把這一項的每一格都清空。"],
      [(form) => form.set("items.5.text", "只有說明"), "「品項」第 6 項少了名稱。不要這一項，就把這一項的每一格都清空。"],
      [(form) => form.set("features.2.text", ""), "「特色」第 3 項少了說明。標題和說明都要寫；不要這一項，就把兩格都清空。"],
      [(form) => form.set("info.5.value", "只有內容"), "資訊第 6 列還沒選項目（例如「電話」「地址」）。不要這一列，就把內容清空。", "f-info-5-label"],
      [(form) => form.set("info.5.label", "電話"), "資訊第 6 列少了內容。不要這一列，就把項目改回「請選擇」。", "f-info-5-value"],
      [(form) => (form.set("info.5.label", CUSTOM), form.set("info.5.value", "有內容")), "資訊第 6 列選了「自己寫」，但是還沒寫項目的名稱。", "f-info-5-custom"],
      [(form) => (form.set("info.5.label", CUSTOM), form.set("info.5.custom", "長".repeat(LIMITS.info.label + 1)), form.set("info.5.value", "有內容")), `資訊第 6 列自己寫的項目最多 ${LIMITS.info.label} 個字，現在是 ${LIMITS.info.label + 1} 個字。請寫短一點。`, "f-info-5-custom"],
    ];
    const targets = { "名稱一定要寫。": "f-name", "主標題至少要寫一行。": "f-hero-headline-0" };
    for (const [change, message, target = targets[message]] of cases) {
      const response = await edit(site, change);
      assert.equal(response.status, 400, message);
      assert.deepEqual(problems(response), [message]);
      // 清單上的每一行都是連結，點了就跳到那一格（那一格真的有這個 id，而且所在的那一區是打開的）。
      const [[id]] = problemLinks(response);
      if (target) assert.equal(id, target, message);
      assert.equal(response.text.split(` id="${id}"`).length - 1, 1, `${message} → #${id}`);
      const before = response.text.slice(0, response.text.indexOf(` id="${id}"`));
      assert.match(before.slice(before.lastIndexOf('<details class="group"')), /^<details class="group" open>/, message);
      const add = before.lastIndexOf('<details class="add"');
      if (add > before.lastIndexOf("</details>")) assert.match(before.slice(add), /^<details class="add" open>/, message);
    }
    // 下拉選單送來清單以外的值：當作沒選（那一列是空的，就什麼都沒改）。
    went(await edit(site, (form) => form.set("info.5.label", "<script>")), site, "same");
    assert.equal(state(site.slug).draft, null);
  });

  it("夾了看不見的字元：拿掉之後照存，但會告訴客戶", async () => {
    const response = await edit(site, (form) => form.set("tagline", "看不見\u200b的\u202e字\u0007元"));
    assert.equal(response.status, 303);
    assert.equal(response.headers.location, `/edit/${site.slug}/review`);
    assert.equal(flashOf(response), "cleaned");
    assert.equal(state(site.slug).draft.json.tagline, "看不見的字 元");
    const review = await follow(site, response);
    assert.ok(review.text.includes("你寫的字裡夾了看不見的字元，我們拿掉了。"));
    assert.deepEqual(review.headers["set-cookie"], [clearFlash(site.slug)]);
    assert.ok(changes(review.text).some((line) => line.endsWith("「看不見的字 元」")));
    // 沒有這回事的時候不說；網址上寫什麼都不說（那句話只從我們自己設的 Cookie 來）。
    assert.ok(!(await get(site, `/edit/${site.slug}/review`)).text.includes("看不見的字元"));
    assert.ok(!(await get(site, `/edit/${site.slug}/review?note=cleaned`)).text.includes("看不見的字元"));
    assert.ok(!(await get(site, `/edit/${site.slug}/review?note=<b>`)).text.includes("<b>"));
    // 多打的空白只是整理掉，不算。
    assert.equal((await edit(site, (form) => form.set("tagline", "  前後  有空白  "))).headers.location, `/edit/${site.slug}/review`);
    assert.equal(state(site.slug).draft.json.tagline, "前後 有空白");
    await discard(site);
  });

  it("表單是舊的（在別的分頁又存過一次）：不存，說明原因，畫出最新的內容", async () => {
    const page = await get(site, `/edit/${site.slug}`);
    const old = formFields(page.text, `/edit/${site.slug}`);
    assert.equal((await edit(site, (form) => form.set("name", "先存的"))).status, 303);
    old.set("name", "後存的");
    const response = await post(site, `/edit/${site.slug}`, old);
    assert.equal(response.status, 409);
    assert.match(alert(response), /這一頁打開之後，內容又被改過了.*你剛剛打的字還在，請檢查後再存一次。/);
    assert.equal(state(site.slug).draft.json.name, "先存的");
    // 沒有存，但是剛剛打的字留在重新畫的表單裡；表單本身已經是照最新的內容（basis 是新的），再存一次就存得進去。
    const kept = formFields(response.text, `/edit/${site.slug}`);
    assert.equal(kept.get("name"), "後存的");
    assert.notEqual(kept.get("basis"), old.get("basis"));
    assert.doesNotMatch(response.text, /class="error" role="alert">「品項」/);
    assert.equal((await post(site, `/edit/${site.slug}`, kept)).headers.location, `/edit/${site.slug}/review`);
    assert.equal(state(site.slug).draft.json.name, "後存的");
    assert.equal((await edit(site, (form) => form.set("name", "先存的"))).status, 303);
    for (const basis of ["", "1.0", "x", "1.1e3"]) {
      old.set("basis", basis);
      assert.equal((await post(site, `/edit/${site.slug}`, old)).status, 409, basis);
    }
    // 發布也一樣：按的是舊的那一頁，就不發布。
    const stale = await post(site, `/edit/${site.slug}/publish`, { at: String(state(site.slug).draft.updated_at - 1) });
    assert.equal(stale.status, 409);
    assert.match(alert(stale), /又存過一次，所以剛剛沒有發布/);
    assert.equal(state(site.slug).live, 1);
    for (const bad of [{}, { at: "x" }, { at: "-1" }]) assert.equal((await post(site, `/edit/${site.slug}/publish`, bad)).status, 400);
    await discard(site);
  });

  it("草稿過期（存了之後公開的那一版變了）：不發布、說明原因、可以放棄；不會默默蓋掉中間的變動", async () => {
    assert.equal((await edit(site, (form) => form.set("name", "過期的草稿"))).status, 303);
    const path = await previewUrl(site);
    // 不經過後台，直接換掉公開的那一版（正常操作做不到：草稿開著時照片與回到上一版都被擋下來）。
    const moved = { ...state(site.slug).content, tagline: "中間的變動" };
    force(site.slug, moved);
    const before = state(site.slug);
    const response = await post(site, `/edit/${site.slug}/publish`, { at: String(before.draft.updated_at) });
    assert.equal(response.status, 409);
    assert.match(alert(response), /你存了這份修改之後，網站又變了/);
    assert.doesNotMatch(response.text, /\/publish"|\/preview"|繼續修改<|修改存好了/);
    assert.ok(response.text.includes("<h1>這份修改不能發布了</h1>"));
    assert.ok(response.text.includes(`href="/edit/${site.slug}/discard">放棄修改</a>`));
    // 改了什麼還看得到，方便重新改一次。
    assert.ok(changes(response.text).some((line) => line.includes("過期的草稿")));
    const now = state(site.slug);
    assert.deepEqual([now.live, now.content.tagline, now.draft.json.name], [before.live, "中間的變動", "過期的草稿"]);
    assert.ok((await send(site.host)).text.includes("中間的變動"));
    // review 說一樣的話；表單不能接著改（會帶去 review）；再存也存不進去。
    const review = await get(site, `/edit/${site.slug}/review`);
    assert.match(alert(review), /網站又變了/);
    assert.equal((await get(site, `/edit/${site.slug}`)).headers.location, `/edit/${site.slug}/review`);
    assert.equal((await post(site, `/edit/${site.slug}`, { name: "硬要存", basis: `${now.live}.${now.draft.updated_at}` })).headers.location, `/edit/${site.slug}/review`);
    assert.equal(state(site.slug).draft.json.name, "過期的草稿");
    // 預覽還看得到（方便對照），放棄之後就沒有了，可以重新改。
    assert.equal((await send(site.host, path)).status, 200);
    went((await discard(site)), site, "discarded");
    assert.equal((await send(site.host, path)).status, 404);
    assert.equal(formFields((await get(site, `/edit/${site.slug}`)).text, `/edit/${site.slug}`).get("tagline"), "中間的變動");
  });
});

describe("照片與修改", () => {
  it("照片的代號放不進表單：硬塞的欄位沒有用，原本的照片原樣留著；品項的照片跟著品項走", async () => {
    const site = await create(PROMPTS.food);
    const other = await create(PROMPTS.food);
    assert.equal((await upload(other, "hero", photos.c)).status, 303);
    const foreign = state(other.slug).content.photos.hero;
    for (const [slot, bytes] of [["hero", photos.a], ["gallery", photos.b], ["item-0", photos.c], ["item-2", photos.a]]) assert.equal((await upload(site, slot, bytes)).status, 303, slot);
    const before = state(site.slug);
    const [first, , third] = before.content.items.list.map((item) => item.photo);
    assert.ok(idOf(first) && idOf(third));

    // 原樣送回：照片都在，沒有草稿。
    went((await edit(site)), site, "same");
    // 硬塞各種照片欄位、版型、別人的照片代號。
    const response = await edit(site, (form) => {
      form.set("name", "塞照片");
      for (const name of ["photos.hero", "photos.story", "photos[hero]", "hero.photo", "photo", "items.1.photo", "items.0.photo", "photos.gallery.0", "photos.gallery"]) form.set(name, foreign);
      form.set("items.1.photo", first);
      form.set("items.0.from", "2");
      form.set("template", "portfolio");
      form.set("photos", JSON.stringify({ hero: foreign, story: "stock:service-1", gallery: [foreign] }));
      form.set("story.text", `故事裡寫 ${foreign} 也只是文字`);
    });
    assert.equal(response.status, 303, response.text);
    let draft = state(site.slug).draft.json;
    assert.deepEqual(draft.photos, before.content.photos);
    assert.deepEqual(draft.items.list.map((item) => item.photo), before.content.items.list.map((item) => item.photo));
    assert.equal(draft.template, "food");
    const preview = await send(site.host, await previewUrl(site));
    assert.ok(!srcs(preview.text).some((src) => src.includes(idOf(foreign))));
    assert.equal((await send(site.host, `/_z/photo/${idOf(foreign)}`)).status, 404);

    // 換順序、拿掉一項：照片跟著原本的品項；被拿掉的那一項的照片不會跑到別的品項上。
    assert.equal((await edit(site, (form) => {
      form.set("items.2.order", "1");
      form.set("items.0.remove", "1");
    })).status, 303);
    draft = state(site.slug).draft.json;
    assert.deepEqual(draft.items.list.map((item) => [item.name, item.photo]), [[before.content.items.list[2].name, third], [before.content.items.list[1].name, ""]]);
    assert.ok(changes((await get(site, `/edit/${site.slug}/review`)).text).includes(`拿掉了「${before.content.items.list[0].name}」（它的照片也會一起從網站上拿掉）`));
    assert.deepEqual(state(site.slug).photos, before.photos);
  });

  it("兩個分頁、品項有照片：舊的分頁送出時不存；品項換了位置就整區換成最新的並說清楚，照片不會配到別的品項上", async () => {
    const site = await create(PROMPTS.food);
    assert.equal((await upload(site, "item-0", photos.a)).status, 303);
    const start = state(site.slug).content;
    const [first, second, third] = start.items.list.map((item) => item.name);
    const shot = start.items.list[0].photo;
    assert.ok(idOf(shot));
    // 舊的分頁：改了名稱與第二項的說明，還沒送出。
    const old = formFields((await get(site, `/edit/${site.slug}`)).text, `/edit/${site.slug}`);
    old.set("name", "舊分頁打的名字");
    old.set("items.1.text", "舊分頁打的說明");
    // 另一個分頁先把有照片的那一項搬到最後面，存起來。
    assert.equal((await edit(site, (form) => form.set("items.0.order", "3"))).status, 303);
    assert.deepEqual(state(site.slug).draft.json.items.list.map((item) => [item.name, item.photo]), [[second, ""], [third, ""], [first, shot]]);
    // 舊的分頁送出：409，沒有存。品項那一區換成最新的（照片還在原本那一項），其他地方打的字還在。
    const response = await post(site, `/edit/${site.slug}`, old);
    assert.equal(response.status, 409);
    assert.match(alert(response), /你剛剛打的字還在，請檢查後再存一次。/);
    assert.ok(response.text.includes("「品項」那一區在別的地方改過，而且裡面有照片。為了不把照片配到別的項目上，那一區換成了最新的內容"));
    const kept = formFields(response.text, `/edit/${site.slug}`);
    assert.equal(kept.get("name"), "舊分頁打的名字");
    assert.deepEqual([0, 1, 2].map((slot) => kept.get(`items.${slot}.name`)), [second, third, first]);
    assert.notEqual(kept.get("items.1.text"), "舊分頁打的說明");
    assert.equal(state(site.slug).draft.json.name, start.name);
    // 照著那一頁再存一次：名稱改了，照片還是在原本那個品項上。
    assert.equal((await post(site, `/edit/${site.slug}`, kept)).headers.location, `/edit/${site.slug}/review`);
    const draft = state(site.slug).draft.json;
    assert.equal(draft.name, "舊分頁打的名字");
    assert.deepEqual(draft.items.list.map((item) => [item.name, item.photo]), [[second, ""], [third, ""], [first, shot]]);

    // 沒有照片牽涉在內的網站：品項不一樣只提醒，打的字都留著。
    const plain = await create(PROMPTS.food);
    const stale = formFields((await get(plain, `/edit/${plain.slug}`)).text, `/edit/${plain.slug}`);
    stale.set("items.0.name", "舊分頁改的名字");
    assert.equal((await edit(plain, (form) => form.set("tagline", "別的分頁先存"))).status, 303);
    const warned = await post(plain, `/edit/${plain.slug}`, stale);
    assert.equal(warned.status, 409);
    assert.ok(warned.text.includes("「品項」那一區和最新的內容不一樣"));
    assert.equal(formFields(warned.text, `/edit/${plain.slug}`).get("items.0.name"), "舊分頁改的名字");
    // 另一個分頁的修改沒有被蓋掉的危險：重新畫的表單裡，沒動過的欄位是客戶當時看到的值，他看得到、可以改。
    assert.equal(state(plain.slug).draft.json.tagline, "別的分頁先存");
  });

  it("從表單加一列「電話」：網站上那一列可以直接點，也多一顆「撥打電話」；營業時間寫成數字不會變成電話", async () => {
    const site = await create(PROMPTS.portfolio);
    const before = (await send(site.host)).text;
    assert.ok(!before.includes('aria-labelledby="contact"'));
    const page = await get(site, `/edit/${site.slug}`);
    assert.ok(page.text.includes("這一區現在不會出現在網站上，因為一列資訊都沒有。"));
    const fields = formFields(page.text, `/edit/${site.slug}`);
    // 沒動過的表單：項目是「請選擇」。
    assert.equal(fields.get("info.0.label"), "");
    fields.set("info.0.label", "電話");
    fields.set("info.0.value", "0912-345-678");
    fields.set("info.1.label", "營業時間");
    fields.set("info.1.value", "0900-1800");
    assert.equal((await post(site, `/edit/${site.slug}`, fields)).headers.location, `/edit/${site.slug}/review`);
    const lines = changes((await get(site, `/edit/${site.slug}/review`)).text);
    assert.ok(lines.includes("加了「電話」：0912-345-678") && lines.includes("加了「營業時間」：0900-1800"), lines.join("\n"));
    assert.equal((await publish(site)).status, 303);
    assert.deepEqual(state(site.slug).content.info, [{ label: "電話", value: "0912-345-678" }, { label: "營業時間", value: "0900-1800" }]);
    const html = (await send(site.host)).text;
    assert.ok(html.includes(`<div><dt>電話</dt><dd><a href="tel:0912345678">0912-345-678</a></dd></div><div><dt>營業時間</dt><dd>0900-1800</dd></div>`));
    assert.match(html, /<a class="[a-z -]+" href="tel:0912345678">撥打電話/);
    assert.equal(html.split('href="tel:').length - 1, 2);
    // 再打開表單：選中的是「電話」；原樣送回，什麼都沒變。
    const again = await get(site, `/edit/${site.slug}`);
    assert.ok(again.text.includes('<option value="電話" selected>電話</option>'));
    went(await edit(site), site, "same");
  });

  it("預覽裡的照片走預覽的網址：只送草稿用到的，不留快取；公開的網址還是只送公開那一版的", async () => {
    const site = await create(PROMPTS.food);
    for (const [slot, bytes] of [["hero", photos.a], ["item-0", photos.b]]) assert.equal((await upload(site, slot, bytes)).status, 303);
    const live = state(site.slug).content;
    const [hero, item] = [idOf(live.photos.hero), idOf(live.items.list[0].photo)];
    assert.equal((await edit(site, (form) => form.set("items.0.remove", "1"))).status, 303);
    const path = await previewUrl(site);
    const preview = await send(site.host, path);
    // 圖片的網址都帶著預覽的鑰匙（或是示意照片），草稿拿掉的那一張不在裡面。
    const shown = srcs(preview.text);
    assert.ok(shown.includes(`${path}/photo/${hero}`));
    for (const src of shown) assert.match(src, new RegExp(`^(${path}/photo/[0-9a-f]{32}|/_z/stock/[a-z0-9-]+\\.jpg)$`));
    assert.ok(!preview.text.includes(item));
    await noBrokenImages(site, preview.text);
    const photo = await send(site.host, `${path}/photo/${hero}`);
    assert.deepEqual(
      [photo.status, photo.headers["content-type"], photo.headers["cache-control"], photo.headers["x-robots-tag"], photo.headers["x-content-type-options"], photo.headers["content-security-policy"], photo.headers["cross-origin-resource-policy"]],
      [200, "image/jpeg", "no-store", "noindex, nofollow", "nosniff", "default-src 'none'", "same-origin"],
    );
    assert.ok(photo.bytes.equals((await send(site.host, `/_z/photo/${hero}`)).bytes));
    // 草稿沒用到的、別的代號、鑰匙不對：404。
    for (const bad of [`${path}/photo/${item}`, `${path}/photo/${"0".repeat(32)}`, `/_z/preview/${"0".repeat(64)}/photo/${hero}`, `${path}/photo/${hero}/x`, `${path}/photo/`]) {
      assert.equal((await send(site.host, bad)).status, 404, bad);
    }
    assert.equal((await send(BASE, `${path}/photo/${hero}`)).status, 404);
    // 公開的網站在發布之前都還有那一張。
    assert.equal((await send(site.host, `/_z/photo/${item}`)).status, 200);
    assert.equal((await publish(site)).status, 303);
    assert.equal((await send(site.host, `/_z/photo/${item}`)).status, 404);
    assert.equal((await send(site.host, `${path}/photo/${hero}`)).status, 404);
    // 檔案還留著（上一版用得到）：回到上一版，那一張又看得到，沒有破圖。
    assert.ok(state(site.slug).photos.includes(item));
    assert.equal((await restore(site)).status, 303);
    const html = (await send(site.host)).text;
    assert.ok(srcs(html).includes(`/_z/photo/${item}`));
    await noBrokenImages(site, html);
  });

  it("有草稿的時候不能放照片、拿掉照片、回到上一版：先發布或放棄。網站與草稿都不動", async () => {
    const site = await create(PROMPTS.food);
    assert.equal((await upload(site, "hero", photos.a)).status, 303);
    assert.equal((await edit(site, (form) => form.set("name", "有草稿"))).status, 303);
    const before = state(site.slug);
    const fresh = await upload(site, "gallery", photos.b);
    assert.equal(fresh.status, 409);
    assert.match(alert(fresh), /你有一份還沒發布的修改。請先發布或放棄那份修改，再來換照片。/);
    const gone = await removePhoto(site, "hero");
    assert.equal(gone.status, 409);
    assert.match(alert(gone), /你有一份還沒發布的修改/);
    const back = await post(site, `/edit/${site.slug}/restore`, { live: String(before.live), prev: String(before.prev) });
    assert.equal(back.status, 409);
    assert.match(alert(back), /請先發布或放棄那份修改，再回到上一版/);
    // 同時送很多次也一樣擋得住。
    const burst = await Promise.all(Array.from({ length: 6 }, (_, index) => (index % 2 ? upload(site, "story", photos.c) : removePhoto(site, "hero"))));
    for (const response of burst) assert.equal(response.status, 409);
    const now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions, now.photos, now.draft], [before.live, before.prev, before.versions, before.photos, before.draft]);
    // 發布之後就可以了。
    assert.equal((await publish(site)).status, 303);
    assert.equal((await upload(site, "gallery", photos.b)).status, 303);
    assert.equal((await removePhoto(site, "hero")).status, 303);
  });

  it("回到上一版不會有破圖：換掉、拿掉的照片留到下一次發布；張數與空間算的是留著的檔案，完成頁的數字是真的", async () => {
    const site = await create(PROMPTS.food);
    assert.equal((await upload(site, "hero", photos.a)).status, 303);
    const a = idOf(state(site.slug).content.photos.hero);
    assert.equal((await upload(site, "hero", photos.b)).status, 303);
    const b = idOf(state(site.slug).content.photos.hero);
    // 兩張都留著：公開的網址只送現在那一張。
    let now = state(site.slug);
    assert.deepEqual(now.photos, [a, b].sort());
    assert.deepEqual([(await send(site.host, `/_z/photo/${a}`)).status, (await send(site.host, `/_z/photo/${b}`)).status], [404, 200]);
    const used = now.rows.reduce((sum, row) => sum + row.size, 0);
    const done = (await get(site, `/done/${site.slug}`)).text;
    assert.ok(done.includes(`這個網站還可以再放 ${PHOTOS_PER_SITE - 2} 張。</p>`));
    assert.ok(done.includes(`<summary>詳細說明</summary>\n<p class="muted small">最多留 ${PHOTOS_PER_SITE} 張、合計 6 MB，現在留著 2 張、${Math.round(used / 100_000) / 10} MB。`));
    // 回到上一版：封面換回 A，A 拿得到、B 拿不到，沒有破圖。再按一次換回 B。
    assert.equal((await restore(site)).status, 303);
    let html = (await send(site.host)).text;
    assert.ok(srcs(html).includes(`/_z/photo/${a}`) && !html.includes(b));
    await noBrokenImages(site, html);
    assert.deepEqual([(await send(site.host, `/_z/photo/${a}`)).status, (await send(site.host, `/_z/photo/${b}`)).status], [200, 404]);
    assert.equal((await restore(site)).status, 303);
    html = (await send(site.host)).text;
    assert.ok(srcs(html).includes(`/_z/photo/${b}`));
    await noBrokenImages(site, html);
    assert.deepEqual(state(site.slug).photos, [a, b].sort());

    // 拿掉封面再回到上一版：照片回來了。
    assert.equal((await removePhoto(site, "hero")).status, 303);
    assert.equal((await send(site.host, `/_z/photo/${b}`)).status, 404);
    assert.deepEqual(state(site.slug).photos, [b]);
    assert.equal((await restore(site)).status, 303);
    html = (await send(site.host)).text;
    assert.ok(srcs(html).includes(`/_z/photo/${b}`));
    await noBrokenImages(site, html);

    // 換回沒有封面的那一版，再改文字發布一次：兩版都用不到那張照片了，檔案這時候才刪掉。
    assert.equal((await restore(site)).status, 303);
    assert.equal((await edit(site, (form) => form.set("name", "改一次"))).status, 303);
    assert.equal((await publish(site)).status, 303);
    assert.deepEqual(state(site.slug).photos, []);
    now = state(site.slug);
    assert.equal(now.versions.length, 2);
    await noBrokenImages(site, (await send(site.host)).text);
    assert.equal((await restore(site)).status, 303);
    await noBrokenImages(site, (await send(site.host)).text);
  });

  it("萬一上一版的照片不見了（資料被別的方式動過）：回到上一版時那個位置當作沒有照片，不會出現破圖", async () => {
    const site = await create(PROMPTS.food);
    assert.equal((await upload(site, "hero", photos.a)).status, 303);
    assert.equal((await upload(site, "gallery", photos.b)).status, 303);
    const before = state(site.slug).content;
    const [hero, shot] = [idOf(before.photos.hero), idOf(before.photos.gallery[0])];
    assert.equal((await removePhoto(site, "hero")).status, 303);
    query(`DELETE FROM photos WHERE id = ${quote(hero)}`);
    assert.equal((await restore(site)).status, 303);
    const now = state(site.slug);
    assert.deepEqual([now.content.photos.hero, now.content.photos.gallery], ["", [`upload:${shot}`]]);
    const html = (await send(site.host)).text;
    assert.ok(!html.includes(hero));
    await noBrokenImages(site, html);
    assert.equal(now.versions.length, 2);
  });
});

describe("頁面本身", () => {
  it("donePage()：有草稿時不載入腳本；沒有上一版就沒有那顆按鈕；時間與版號都是數字", () => {
    const content = rich("service");
    const view = { content, url: "http://x.test/", owner: true, slug: "site-abcdefgh" };
    const versions = { live: 3, liveAt: Date.UTC(2026, 0, 3, 3, 4), prev: { version: 2, at: Date.UTC(2026, 0, 2, 3, 4) }, draft: null, items: "服務項目" };
    const read = async (extra) => {
      const response = donePage({ ...view, ...extra });
      return { text: await response.text(), policy: response.headers.get("content-security-policy") };
    };
    return (async () => {
      const plain = await read({ versions });
      assert.ok(plain.text.includes("現在網站上的是 2026 年 1 月 3 日 11:04 發布的那一版。上一版是 2026 年 1 月 2 日 11:04 發布的"));
      assert.ok(plain.text.includes(">回到上一版</button>"));
      // 公開的版號比另一版小：剛剛按過「回到上一版」，按鈕照實寫成「換回剛才那一版」。
      const swapped = await read({ versions: { ...versions, live: 2, prev: { version: 3, at: Date.UTC(2026, 0, 3, 3, 4) } } });
      assert.ok(swapped.text.includes(">換回剛才那一版</button>") && swapped.text.includes("剛才那一版是 2026 年 1 月 3 日 11:04 發布的"));
      assert.ok(!swapped.text.includes(">回到上一版</button>"));
      // 剛做完的事寫在最上面（網址的上面）。
      const told = await read({ versions, did: "published" });
      assert.ok(told.text.indexOf(DID.published) > 0 && told.text.indexOf(DID.published) < told.text.indexOf('class="address"'));
      assert.ok(plain.text.includes('name="live" value="3"><input type="hidden" name="prev" value="2">'));
      assert.match(plain.policy, /script-src 'self'$/);
      const first = await read({ versions: { ...versions, prev: null } });
      assert.doesNotMatch(first.text, /回到上一版<\/button>|換回剛才那一版|\/restore/);
      const drafting = await read({ versions: { ...versions, draft: { at: Date.UTC(2026, 0, 2, 3, 4) } } });
      assert.doesNotMatch(drafting.text, /<script|\/restore|data-photo-form/);
      assert.doesNotMatch(drafting.policy, /script-src/);
      assert.ok(drafting.text.includes("你有一份還沒發布的修改（2026 年 1 月 2 日 11:04 存的）"));
      // 不是建立者：就算帶了 versions、did 也什麼都不顯示。
      const guest = await read({ owner: false, versions, did: "published" });
      assert.doesNotMatch(guest.text, /修改網站|回到上一版|發布了|<form|<script/);
    })();
  });

  it("資訊列的連結：項目是聯絡用的那幾種，而且整個值符合那一種的寫法，才做成連結；網址都是我們自己組的", () => {
    const base = rich("food");
    const render = (label, value) => {
      const content = normalize({ ...base, info: [{ label, value }] });
      const html = siteBody(content, HOME);
      const box = html.slice(html.indexOf('<section class="sec contact'), html.indexOf("<footer"));
      return { hrefs: [...box.matchAll(/<a[^>]* href="([^"]*)"/g)].map((match) => match[1]), dt: /<dt>([^<]*)<\/dt>/.exec(box)[1], dd: /<dd>([\s\S]*?)<\/dd>/.exec(box)[1], box };
    };
    // [項目, 內容, 網址, 顯示的字]
    const LINKS = [
      ["電話", "0912-345-678", "tel:0912345678", "0912-345-678"],
      ["電話", "(06) 222 3333", "tel:062223333", "(06) 222 3333"],
      ["電話", "+886912345678", "tel:+886912345678", "+886912345678"],
      ["手機", "0912 345 678", "tel:0912345678", "0912 345 678"],
      ["LINE", "alleycoffee", "https://line.me/ti/p/~alleycoffee", "alleycoffee"],
      ["LINE", "@alley.shop", "https://line.me/R/ti/p/@alley.shop", "@alley.shop"],
      ["LINE", "LINE：alley_1", "https://line.me/ti/p/~alley_1", "alley_1"],
      ["line", "abc123", "https://line.me/ti/p/~abc123", "abc123"],
      ["IG", "@alley.coffee", "https://www.instagram.com/alley.coffee/", "@alley.coffee"],
      ["IG", "alley_coffee", "https://www.instagram.com/alley_coffee/", "@alley_coffee"],
      ["IG", "IG：@alley", "https://www.instagram.com/alley/", "@alley"],
      ["Instagram", "alley", "https://www.instagram.com/alley/", "@alley"],
      ["Email", "hi@alley.tw", "mailto:hi@alley.tw", "hi@alley.tw"],
      ["信箱", "a.b+c@mail.alley.com.tw", "mailto:a.b+c@mail.alley.com.tw", "a.b+c@mail.alley.com.tw"],
      ["聯絡方式", "0912-345-678", "tel:0912345678", "0912-345-678"],
    ];
    for (const [label, value, href, text] of LINKS) {
      const { hrefs, dt, dd } = render(label, value);
      // 資訊列一個、按鈕一個，都是同一個我們自己組的網址；客戶選的項目照他選的顯示（「聯絡方式」才換成認出來的那一種）。
      assert.deepEqual(hrefs, [href, href], `${label} ${value}`);
      assert.equal(dt, label === "聯絡方式" ? "電話" : label, `${label} ${value}`);
      assert.ok(dd.includes(`>${text}</a>`), `${label} ${value} ${dd}`);
      assert.match(href, /^(tel:\+?\d{8,13}|mailto:[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+|https:\/\/www\.instagram\.com\/[A-Za-z0-9._]{3,30}\/|https:\/\/line\.me\/(ti\/p\/~|R\/ti\/p\/@)[A-Za-z0-9._-]{1,20})$/);
    }
    // 只顯示文字的：項目不是聯絡用的（就算值長得像電話、Email）、值不是那個項目的寫法、各種想塞網址的把戲。
    const PLAIN = [
      ["營業時間", "0900-1800"],
      ["營業時間", "09001800"],
      ["營業時間", "0912-345-678"],
      ["公休日", "0912345678"],
      ["地址", "hi@alley.tw"],
      ["服務地區", "IG：@alley"],
      ["服務時間", "LINE：alley"],
      ["統編", "12345678"],
      ["電話號碼", "0912-345-678"],
      ["電話 ", "0912-345-678x"],
      ["電話", "0900-1800 每天"],
      ["電話", "hi@alley.tw"],
      ["電話", "IG：@alley"],
      ["電話", "LINE：alley"],
      ["電話", "tel:0912345678"],
      ["電話", "０９１２３４５６７８"],
      ["電話", "0912345678,,,1234"],
      ["電話", "0912-345-678 / 02-2222-3333"],
      ["電話", "1234567"],
      ["手機", "javascript:alert(1)"],
      ["Email", "0912-345-678"],
      ["Email", "hi@alley.tw?bcc=x@evil.test"],
      ["Email", "mailto:hi@alley.tw"],
      ["Email", "hi@alley.tw, x@evil.test"],
      ["Email", "hi@@alley.tw"],
      ["Email", "<hi@alley.tw>"],
      ["信箱", "hi@alley..tw"],
      ["IG", "hi@alley.tw"],
      ["IG", "https://www.instagram.com/alley"],
      ["IG", "alley/." + "./evil"],
      ["IG", "@a/." + "./b"],
      ["IG", "alley?x=1"],
      ["IG", "alley#x"],
      ["IG", "explore"],
      ["IG", "@accounts"],
      ["IG", "ab"],
      ["IG", ".alley"],
      ["IG", "al..ley"],
      ["IG", "alley coffee"],
      ["IG", "alley%2f..%2fevil"],
      ["IG", "LINE：alley"],
      ["LINE", "https://line.me/ti/p/~x"],
      ["LINE", "//evil.test"],
      ["LINE", "evil.test/x"],
      ["LINE", "alley?x"],
      ["LINE", "~alley"],
      ["LINE", "a b"],
      ["LINE", "--"],
      ["LINE", "id"],
      ["LINE", "0912-345-678"],
      ["LINE", "0912345678"],
      ["LINE", "IG：@alley"],
      ["LINE", "a".repeat(21)],
      ["LINE", "javascript:alert(1)"],
      ["聯絡方式", "alleycoffee"],
      ["聯絡方式", "@alley.coffee"],
      ["聯絡方式", "0900-1800 每天"],
      ["電話", `"><a href=javascript:alert(1)>x`],
      ["LINE", `x" onclick="alert(1)`],
    ];
    for (const [label, value] of PLAIN) {
      const content = normalize({ ...base, info: [{ label, value }] });
      const { hrefs, dd, box } = render(label, value);
      assert.deepEqual(hrefs, [], `${label} ${value}`);
      assert.equal(dd, escape(content.info[0].value), `${label} ${value}`);
      assert.doesNotMatch(box, /<a | href="| onclick="/, `${label} ${value}`);
    }
    // 好幾列都認得出來：每一列各自是連結，按鈕只有一顆（第一個）。時間那一列不是連結。
    const many = normalize({ ...base, info: [{ label: "營業時間", value: "0900-1800" }, { label: "電話", value: "0912-345-678" }, { label: "LINE", value: "@alley" }, { label: "IG", value: "alley.coffee" }] });
    const html = siteBody(many, HOME);
    const contact = html.slice(html.indexOf('<section class="sec contact'), html.indexOf("<footer"));
    // 按鈕放在資訊列的前面還是後面由風格決定，所以不比順序。
    assert.deepEqual([...contact.matchAll(/ href="([^"]*)"/g)].map((match) => match[1]).sort(), ["tel:0912345678", "tel:0912345678", "https://line.me/R/ti/p/@alley", "https://www.instagram.com/alley.coffee/"].sort());
    assert.match(contact, /<a class="[a-z -]+" href="tel:0912345678">撥打電話/);
    assert.ok(contact.includes("<dt>營業時間</dt><dd>0900-1800</dd>"));
    // 對外的連結有 rel；整頁的 href 除了頁內錨點與回後台，就只有上面這幾個。
    assert.equal(contact.split('rel="noopener noreferrer"').length - 1, 2);
    for (const href of [...html.matchAll(/ href="([^"]*)"/g)].map((match) => match[1])) assert.match(href, /^(#[a-z]+|http:\/\/sites\.test|tel:0912345678|https:\/\/line\.me\/R\/ti\/p\/@alley|https:\/\/www\.instagram\.com\/alley\.coffee\/)$/);
    // 可以做成連結的項目就是固定的這幾個；表單的下拉選單裡聯絡用的四種都在裡面。
    assert.deepEqual(Object.keys(CONTACT_LABELS).sort(), ["email", "ig", "instagram", "line", "信箱", "手機", "聯絡方式", "電話"].sort());
    for (const label of ["電話", "LINE", "IG", "Email", "聯絡方式"]) assert.ok(INFO_LABELS.includes(label) && Object.hasOwn(CONTACT_LABELS, label.toLowerCase()), label);
    for (const label of ["地址", "營業時間", "公休日", "服務地區", "服務時間"]) assert.ok(INFO_LABELS.includes(label) && !Object.hasOwn(CONTACT_LABELS, label.toLowerCase()), label);
    for (const label of ["__proto__", "constructor", "toString"]) assert.deepEqual(render(label, "0912-345-678").hrefs, [], label);
  });

  it("資訊列的項目是下拉選單：清單裡的直接選，其他的用「自己寫」原樣帶著；送回來一個字都不變", () => {
    const content = rich("food");
    const fields = toFields(content);
    assert.deepEqual([fields["info.0.label"], fields["info.0.custom"]], ["聯絡方式", ""]);
    assert.deepEqual([fields["info.1.label"], fields["info.1.custom"]], ["電話", ""]);
    // 自己寫的項目（就算剛好叫 custom、或帶著 < & " '）用「自己寫」加上原本的字帶著。
    assert.deepEqual([fields["info.2.label"], fields["info.2.custom"]], [CUSTOM, "custom"]);
    assert.deepEqual([fields["info.3.label"], fields["info.3.custom"]], [CUSTOM, `<b>&"'`]);
    assert.deepEqual(normalize(parseFields(new URLSearchParams(fields), content).content), content);
    const parse = (change) => parseFields(new URLSearchParams({ ...fields, ...change }), content);
    // 沒選「自己寫」的時候，旁邊那一格寫了什麼都不管。
    assert.deepEqual(parse({ "info.1.custom": "不會用到" }).content.info[1], { label: "電話", value: "0912-345-678" });
    // 選「自己寫」：用那一格的字（一樣整理、限制長度）；寫的剛好是清單裡的項目也可以。
    assert.equal(parse({ "info.1.label": CUSTOM, "info.1.custom": "  停車  " }).content.info[1].label, "停車");
    assert.equal(parse({ "info.1.label": CUSTOM, "info.1.custom": "LINE" }).content.info[1].label, "LINE");
    assert.equal(toFields(parse({ "info.1.label": CUSTOM, "info.1.custom": "LINE" }).content)["info.1.label"], "LINE");
    // 清單以外的值當作沒選。
    for (const bad of ["<script>", "電話 ", "自己寫", "__proto__"]) assert.match(parse({ "info.1.label": bad }).errors["info.1.label"], /還沒選項目/, bad);
    assert.deepEqual(INFO_LABELS, ["電話", "LINE", "IG", "Email", "地址", "營業時間", "公休日", "服務地區", "服務時間", "聯絡方式"]);
    for (const label of INFO_LABELS) assert.ok([...label].length <= LIMITS.info.label && label !== CUSTOM);
  });

  it("修改表單的樣子：項目的下拉選單與範例、框的標題帶著名稱、順序只給用得到的位置、每一區寫著網站上的標題", async () => {
    const content = normalize({ ...rich("food"), items: { ...rich("food").items, list: rich("food").items.list.slice(0, 2) }, info: rich("food").info.slice(0, 2) });
    const view = { slug: "site-abcdefgh", source: content, basis: "1.0", draft: false, fields: toFields(content), errors: {} };
    const html = await editPage(view).text();
    // 項目：下拉選單（請選擇、清單、自己寫），選中的是現在的項目；內容有符合常見用法的範例。
    const select = /<select class="kind" id="f-info-1-label" name="info\.1\.label">([\s\S]*?)<\/select>/.exec(html)[1];
    assert.deepEqual([...select.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map((match) => [match[1], match[3], Boolean(match[2])]), [
      ["", "請選擇", false],
      ...INFO_LABELS.map((label) => [label, label, label === "電話"]),
      [CUSTOM, "自己寫", false],
    ]);
    assert.ok(html.includes(`id="f-info-1-value" name="info.1.value" maxlength="${LIMITS.info.value}" placeholder="例如：0912-345-678" value="0912-345-678"`));
    assert.ok(html.includes(`id="f-info-1-custom" name="info.1.custom" maxlength="${LIMITS.info.label}"`));
    // 框的標題帶著現在的名稱（經過 escape）。
    assert.ok(html.includes("<legend>第 2 項：品項 2</legend>") && html.includes("<legend>第 1 項：特色 1</legend>"));
    assert.ok(html.includes("<legend>第 1 列：聯絡方式</legend>") && html.includes("<legend>第 2 列：電話</legend>"));
    const custom = await editPage({ ...view, source: rich("food"), fields: toFields(rich("food")) }).text();
    assert.ok(custom.includes("<legend>第 4 列：&lt;b&gt;&amp;&quot;&#39;</legend>") && !custom.includes("<b>"));
    // 「排在第幾個」：已經有的項目只給 1 到現在的項數，新加的多一個（預設排最後面）；下面有一句說明。
    const order = (name) => [.../<select id="[^"]*" name="([^"]*)">([\s\S]*?)<\/select>/g[Symbol.matchAll](html)].find((match) => match[1] === name)[2];
    const options = (name) => [...order(name).matchAll(/<option value="(\d)"( selected)?>/g)].map((match) => match[1] + (match[2] ? "*" : ""));
    assert.deepEqual(options("items.0.order"), ["1*", "2"]);
    assert.deepEqual(options("items.1.order"), ["1", "2*"]);
    for (const slot of [2, 3, 4, 5]) assert.deepEqual(options(`items.${slot}.order`), ["1", "2", "3*"], String(slot));
    assert.deepEqual(options("features.2.order"), ["1", "2", "3*"]);
    assert.deepEqual(options("info.5.order"), ["1", "2", "3*"]);
    assert.equal(html.split("只要改想搬的那一項，其他的會自動往後排。").length - 1, 6 + 3 + 6);
    // 新加的不動順序就排在最後面；兩個新加的照格子的順序。
    const fields = new URLSearchParams(view.fields);
    fields.set("items.4.name", "後加的");
    fields.set("items.2.name", "先加的");
    assert.deepEqual(parseFields(fields, content).content.items.list.map((item) => item.name), ["品項 1", "品項 2", "先加的", "後加的"]);
    fields.set("items.4.order", "1");
    assert.deepEqual(parseFields(fields, content).content.items.list.map((item) => item.name), ["後加的", "品項 1", "品項 2", "先加的"]);
    // 每一區收起來時寫著網站上的標題（客戶的字，經過 escape）；區的名稱和網站選單上的叫法一樣。
    const titled = normalize({ ...content, features: { ...content.features, title: `這是一間 <怎樣> 的店` } });
    const titledHtml = await editPage({ ...view, source: titled, fields: toFields(titled) }).text();
    assert.ok(titledHtml.includes(`<summary><span>特色</span><span class="sub">網站上的標題：這是一間 &lt;怎樣&gt; 的店</span></summary>`));
    for (const template of ["food", "service", "portfolio"]) for (const [block, word] of Object.entries(WORDS[template])) assert.equal(word, LABELS[template][block], `${template} ${block}`);
    // 抽象的欄位有範例；每一格都寫了上限（沒有腳本，打到上限時不會有別的提示）。
    for (const part of ['placeholder="例如：台南・巷子裡的咖啡店"', 'placeholder="例如：我們的堅持"', 'placeholder="例如：這是一間怎樣的店"', 'placeholder="例如：只有週末才有"', 'placeholder="例如：外帶"', 'placeholder="例如：停車"']) assert.ok(html.includes(part), part);
    const inputs = [...html.matchAll(/<(?:input|textarea) id="([^"]*)" name="[^"]*" maxlength="(\d+)"/g)];
    assert.ok(inputs.length > 60);
    assert.ok(html.split(/最多 \d+ 個字<\/span>/).length - 1 >= 40);
    // 一格是一行的（主標題、金句）：每一格前面寫著第幾行，各有自己的 id。
    for (const line of [0, 1, 2]) assert.ok(html.includes(`<div class="line"><label for="f-hero-headline-${line}">第 ${line + 1} 行</label><input id="f-hero-headline-${line}" name="hero.headline.${line}" maxlength="${LIMITS.hero.line}"`), String(line));
    assert.equal(new Set([...html.matchAll(/ id="([^"]*)"/g)].map((match) => match[1])).size, [...html.matchAll(/ id="([^"]*)"/g)].length);
    // 勾了「拿掉這一項」的那一格用 CSS 變淡（沒有腳本）；選「自己寫」才顯示旁邊那一格。
    const css = (await send(BASE, "/_z/style.css")).text;
    assert.ok(css.includes(".edit fieldset:has(>.check.danger input:checked)>:not(.check):not(legend){opacity:.35}"));
    assert.ok(css.includes(`.edit .info-row:has(select.kind option[value=${CUSTOM}]:checked) .custom-label`));
    assert.doesNotMatch(html, /<script|\son[a-z]+=|\sstyle=/i);
  });

  it("不會出現在網站上的那一區：打開就先說為什麼、要加什麼", async () => {
    const content = normalize({ ...rich("portfolio"), info: [], features: { ...rich("portfolio").features, list: [] }, story: { ...rich("portfolio").story, text: "" } });
    const html = await editPage({ slug: "site-abcdefgh", source: content, basis: "1.0", draft: false, fields: toFields(content), errors: {} }).text();
    assert.ok(!siteBody(content, HOME).includes('aria-labelledby="contact"'));
    assert.ok(html.includes(`<summary><span>聯絡</span><span class="sub">現在不會出現在網站上</span></summary>\n<p class="absent">「聯絡」這一區現在不會出現在網站上，因為一列資訊都沒有。在下面按「＋ 加一列」，加上電話、地址或營業時間就會出現。</p>`));
    assert.ok(html.includes(`<p class="absent">「合作方式」這一區現在不會出現在網站上，因為一項都還沒有。`));
    assert.ok(html.includes(`<p class="absent">「關於我」這一區現在不會出現在網站上，因為還沒有內文。`));
    assert.equal(html.split('<p class="absent">').length - 1, 3);
    // 有內容的那幾區沒有這句話。
    const full = await editPage({ slug: "site-abcdefgh", source: rich("portfolio"), basis: "1.0", draft: false, fields: toFields(rich("portfolio")), errors: {} }).text();
    assert.ok(!full.includes('class="absent"') && !full.includes("現在不會出現在網站上"));
  });

  it("merge()：一層一層合併；__proto__、constructor、prototype 一律跳過", () => {
    const base = { name: "店", hero: { lead: "原本", headline: ["一"] }, info: [{ label: "a", value: "b" }] };
    assert.deepEqual(merge(base, { hero: { lead: "新的" }, info: [] }), { name: "店", hero: { lead: "新的", headline: ["一"] }, info: [] });
    const hostile = JSON.parse('{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"prototype":{"polluted":1},"hero":{"__proto__":{"polluted":1},"constructor":"x","lead":"改了"}}');
    const merged = merge(base, hostile);
    assert.deepEqual(merged, { name: "店", hero: { lead: "改了", headline: ["一"] }, info: base.info });
    assert.equal(Object.getPrototypeOf(merged), Object.prototype);
    assert.equal(Object.getPrototypeOf(merged.hero), Object.prototype);
    for (const key of ["__proto__", "constructor", "prototype"]) assert.equal(Object.hasOwn(merged, key) || Object.hasOwn(merged.hero, key), false, key);
    assert.equal({}.polluted, undefined);
  });

  it("carryOver()：表單是舊的時候留著打的字；照片可能配錯的時候，品項那一區換成最新的", () => {
    const fresh = rich("food");
    const typed = { ...toFields(fresh), name: "打到一半", "info.2.value": "新的內容", "missing.0.drop": "1", "items.0.text": "改了說明" };
    // 品項的名稱和最新的對得起來：全部留著（提醒清單的勾勾不留）。
    const same = carryOver(typed, fresh);
    assert.equal(same.items, "same");
    assert.deepEqual([same.fields.name, same.fields["info.2.value"], same.fields["items.0.text"], same.fields["missing.0.drop"]], ["打到一半", "新的內容", "改了說明", undefined]);
    // 對不起來、但沒有照片牽涉在內：留著，只提醒。
    const renamed = { ...typed, "items.1.name": "改了名字" };
    assert.equal(carryOver(renamed, fresh).items, "differ");
    assert.equal(carryOver(renamed, fresh).fields["items.1.name"], "改了名字");
    // 對不起來、而且最新的內容裡有品項放了照片：品項的每一格換成最新的，其他地方打的字還在。
    const shot = structuredClone(fresh);
    shot.items.list[3].photo = `upload:${"a".repeat(32)}`;
    for (const submitted of [renamed, { ...typed, "items.1.remove": "1" }, { ...typed, "items.0.name": "品項 2", "items.1.name": "品項 1" }]) {
      const reset = carryOver(submitted, shot);
      assert.equal(reset.items, "reset");
      const latest = toFields(shot);
      for (const name of Object.keys(reset.fields).filter((key) => /^items\.\d/.test(key))) assert.equal(reset.fields[name], latest[name], name);
      assert.equal(Object.keys(reset.fields).some((key) => /^items\.\d\.remove$/.test(key)), false);
      assert.deepEqual([reset.fields.name, reset.fields["info.2.value"]], ["打到一半", "新的內容"]);
      // 重新畫的表單再送回來：照片還是在原本那個品項上。
      const again = parseFields(new URLSearchParams(reset.fields), shot).content.items.list;
      assert.deepEqual(again.map((item) => [item.name, item.photo]), shot.items.list.map((item) => [item.name, item.photo]));
    }
    // 只換了「排在第幾個」（名稱沒動）：留著，照片跟著那一項走。
    const moved = carryOver({ ...typed, "items.3.order": "1" }, shot);
    assert.equal(moved.items, "same");
    assert.deepEqual(parseFields(new URLSearchParams(moved.fields), shot).content.items.list.map((item) => [item.name, item.photo])[0], ["品項 4", `upload:${"a".repeat(32)}`]);
  });

  it("siteBody()：預覽的照片路徑只接受固定的寫法，其他的當作沒給", () => {
    const content = rich("food");
    content.photos.hero = `upload:${"a".repeat(32)}`;
    const token = "b".repeat(64);
    assert.ok(siteBody(content, HOME, { photoBase: `/_z/preview/${token}/photo/` }).includes(`src="/_z/preview/${token}/photo/${"a".repeat(32)}"`));
    for (const bad of ["https://evil.test/", "//evil.test/", "/_z/preview/x/photo/", `/_z/preview/${token}/photo/"><script>`, "javascript:"]) {
      assert.ok(siteBody(content, HOME, { photoBase: bad }).includes(`src="/_z/photo/${"a".repeat(32)}"`), bad);
    }
    // 畫完預覽之後，一般的頁面還是原本的路徑。
    assert.ok(siteBody(content, HOME).includes(`src="/_z/photo/${"a".repeat(32)}"`));
  });
});
