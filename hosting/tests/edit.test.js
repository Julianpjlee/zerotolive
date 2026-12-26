import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { LIMITS, normalize, TEMPLATES } from "../src/content.js";
import { describeChanges, PALETTES, parseFields, toFields } from "../src/edit.js";
import { when } from "../src/edit-pages.js";
import { EDIT_BODY_MAX, PHOTOS_PER_SITE } from "../src/limits.js";
import { DID, donePage, readDid } from "../src/pages.js";
import { siteBody } from "../src/site-html.js";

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
const problems = (response) => [.../<div class="problems" role="alert">[\s\S]*?<\/div>/.exec(response.text)?.[0].matchAll(/<li>([^<]*)<\/li>/g) ?? []].map((match) => unescape(match[1]));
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
    info: [1, 2, 3, 4, 5, 6].map((n) => ({ label: n === 1 ? "聯絡方式" : `項目${n}`, value: n === 1 ? "IG：@alley.coffee" : `內容 ${n} & 'x'` })),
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
      assert.equal(response.headers.location, `/done/${site.slug}?did=same`);
      const now = state(site.slug);
      assert.deepEqual([now.live, now.versions.length, now.draft, now.raw], [start.live, 1, null, start.raw]);
      assert.ok((await get(site, response.headers.location)).text.includes(DID.same));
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
      assert.equal(response.headers.location, `/done/${site.slug}?did=same`, response.text);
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
    // 圖示、配色只能從清單選；版型不能換。
    const picked = parseFields(form({ "items.0.icon": "<svg>", "items.1.icon": "star", palette: "navy", template: "portfolio" }), content).content;
    assert.deepEqual([picked.items.list[0].icon, picked.items.list[1].icon, picked.palette, picked.template], ["", "star", content.palette, "food"]);
  });

  it("describeChanges()：一樣的內容沒有差別；改了什麼用白話列出來", () => {
    const before = rich("food");
    assert.deepEqual(describeChanges(before, structuredClone(before)), []);
    const after = structuredClone(before);
    after.name = "新的名字";
    after.palette = "forest";
    after.hero.headline = ["只剩一行"];
    after.items.list = [after.items.list[1], { ...after.items.list[0], text: "新的說明" }, after.items.list[2], { ...after.items.list[3], name: "改名了" }, after.items.list[5], { name: "新品項", icon: "", note: "", text: "", tags: [], photo: "" }];
    after.info = after.info.slice(1);
    after.missing = ["電話"];
    const lines = Object.fromEntries(describeChanges(before, normalize(after)).map((group) => [group.title, group.lines]));
    assert.deepEqual(lines["基本資料"], [`名稱從「測試 & <b>"店"</b> 'x'」改成「新的名字」`, "配色從「磚紅」改成「森林綠」"]);
    assert.deepEqual(lines["第一個畫面"], ["主標題從「第一行／第二行 & 更多／第三行」改成「只剩一行」"]);
    assert.ok(lines["品項"].includes("拿掉了「品項 5」"));
    assert.ok(lines["品項"].includes("加了「新品項」"));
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
  // 換成這個版型的另一種配色。
  let palette;
  before(async () => {
    site = await create(PROMPTS.food, { contact: "IG：@alleycoffee" });
    start = state(site.slug);
    palette = TEMPLATES.food.palettes.find((name) => name !== start.content.palette);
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
    // 表單沒有任何照片或版型的欄位；配色只有這個版型的兩種。
    const names = [...formFields(page.text, `/edit/${site.slug}`).keys()];
    assert.equal(names.some((name) => /photo|template|src|html|css/.test(name)), false);
    assert.deepEqual([...page.text.matchAll(/name="palette" value="([a-z]+)"/g)].map((match) => match[1]), TEMPLATES.food.palettes);
    assert.equal(page.text.includes("upload:") || page.text.includes("stock:"), false);
    // 每個文字欄位都寫了上限。
    assert.ok(page.text.includes(`name="name" maxlength="${LIMITS.name}"`));
    assert.ok(page.text.includes(`name="story.text" maxlength="${LIMITS.story.text}"`));
  });

  it("存起來：變成草稿，公開的網站一個字都沒變；轉到「這次改了什麼」", async () => {
    const response = await edit(site, (form) => {
      form.set("name", "小巷咖啡館");
      form.set("palette", palette);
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
      "加了「可頌」",
      "加了「地址」",
      `不再提醒「${start.content.missing[0]}」`,
    ]) assert.ok(lines.includes(line), `${line}\n${lines.join("\n")}`);
    assert.ok(lines.some((line) => line.startsWith("主標題從") && line.endsWith("巷子裡的 <b>咖啡</b>／" + start.content.hero.headline.slice(1).join("／") + "」")), lines.join("\n"));
    assert.ok(lines.some((line) => line.startsWith("順序換了，現在是：")), lines.join("\n"));
    assert.ok(review.text.includes(`<a class="button" href="/edit/${site.slug}/preview">看預覽</a>`));
    assert.ok(review.text.includes(`<form method="post" action="/edit/${site.slug}/publish">`));
    assert.ok(review.text.includes(`<form method="post" action="/edit/${site.slug}/discard">`));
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
    assert.ok(preview.text.includes(`<div class="site t-food p-${palette}">`));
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
    for (const [host, path] of [
      [site.host, `/_z/preview/${flipped}`],
      [site.host, `/_z/preview/${"0".repeat(64)}`],
      [site.host, `/_z/preview/${theirs}`],
      [other.host, `/_z/preview/${token}`],
      [site.host, `/_z/preview/${token.toUpperCase()}`],
      [site.host, `/_z/preview/${token.slice(1)}`],
      [site.host, `/_z/preview/${token}/`],
      [site.host, `/_z/preview/`],
      [site.host, `/_z/preview/${state(site.slug).draft.token_hash}`],
      [site.host, `/_z/preview/${state(site.slug).draft.salt}`],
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
    // 不是建立者：後台不會告訴他預覽的網址。
    for (const cookie of ["", other.cookie]) assert.equal((await get(site, `/edit/${site.slug}/preview`, { cookie })).status, 403);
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
    assert.equal(response.headers.location, `/done/${site.slug}?did=published`);
    const now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions.map((row) => row.version), now.draft], [2, 1, [1, 2], null]);
    assert.deepEqual(now.content, draft);
    assert.equal(now.versions[0].content, start.raw);
    const html = (await send(site.host)).text;
    assert.ok(html.includes("小巷咖啡館") && html.includes("可頌") && html.includes(`p-${palette}`));
    assert.ok(!html.includes("預覽"));
    assert.equal((await send(site.host, `/_z/preview/${token}`)).status, 404);
    const done = await get(site, response.headers.location);
    assert.ok(done.text.includes(`<p class="notice" role="status">${DID.published}</p>`));
    assert.ok(done.text.includes("data-photo-form"));
    // 那句話只給建立者看；網址上寫別的字不會出現在頁面上。
    assert.ok(!(await get(site, response.headers.location, { cookie: "" })).text.includes(DID.published));
    assert.doesNotMatch((await get(site, `/done/${site.slug}?did=<b>x</b>`)).text, /<b>x|class="notice"/);
    assert.deepEqual(["published", "discarded", "restored", "same", "", "x", "__proto__", "constructor", null, undefined].map(readDid), ["published", "discarded", "restored", "same", "", "", "", "", "", ""]);
    // 沒有草稿了：review、preview、再發布一次，都只是回完成頁，不會多一版。
    for (const path of ["review", "preview"]) assert.equal((await get(site, `/edit/${site.slug}/${path}`)).headers.location, `/done/${site.slug}`);
    assert.equal((await post(site, `/edit/${site.slug}/publish`, { at: "1" })).headers.location, `/done/${site.slug}`);
    assert.equal(state(site.slug).live, 2);
  });

  it("回到上一版：一按就換回去，再按一次換回來；寫出上一版是什麼時候發布的", async () => {
    const before = state(site.slug);
    const done = await get(site, `/done/${site.slug}`);
    assert.ok(done.text.includes(`上一版是 ${when(before.versions[0].created_at)} 發布的`));
    assert.ok(done.text.includes(`<form method="post" action="/edit/${site.slug}/restore"><input type="hidden" name="live" value="2"><input type="hidden" name="prev" value="1">`));
    const fields = formFields(done.text, `/edit/${site.slug}/restore`);
    const response = await post(site, `/edit/${site.slug}/restore`, fields);
    assert.equal(response.status, 303, response.text);
    assert.equal(response.headers.location, `/done/${site.slug}?did=restored`);
    let now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions.length, now.raw], [1, 2, 2, start.raw]);
    assert.equal((await send(site.host)).text, publicBefore);
    // 同一顆按鈕再按一次（舊的分頁、連按兩下）：不會又換回去。
    const again = await post(site, `/edit/${site.slug}/restore`, fields);
    assert.equal(again.status, 409);
    assert.match(alert(again), /網站在你打開這一頁之後變過了/);
    assert.equal(state(site.slug).live, 1);
    // 新的頁面上的按鈕：換回剛剛離開的那一版，時間寫的是那一版發布的時間。
    const page = await get(site, `/done/${site.slug}`);
    assert.ok(page.text.includes(`上一版是 ${when(before.versions[1].created_at)} 發布的`));
    assert.equal((await restore(site)).headers.location, `/done/${site.slug}?did=restored`);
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
    const path = await previewUrl(site);
    assert.equal((await send(site.host, path)).status, 200);
    const response = await post(site, `/edit/${site.slug}/discard`);
    assert.equal(response.status, 303);
    assert.equal(response.headers.location, `/done/${site.slug}?did=discarded`);
    const now = state(site.slug);
    assert.deepEqual([now.live, now.prev, now.versions, now.draft], [before.live, before.prev, before.versions, null]);
    assert.equal((await send(site.host)).text, live);
    assert.equal((await send(site.host, path)).status, 404);
    assert.ok((await get(site, response.headers.location)).text.includes(DID.discarded));
    // 再放棄一次：沒有草稿，只是回完成頁。
    assert.equal((await post(site, `/edit/${site.slug}/discard`)).headers.location, `/done/${site.slug}`);
    // 表單回到公開的內容。
    assert.equal(formFields((await get(site, `/edit/${site.slug}`)).text, `/edit/${site.slug}`).get("name"), "小巷咖啡館");
  });

  it("改回和公開的一模一樣：草稿自動不見", async () => {
    assert.equal((await edit(site, (form) => form.set("name", "暫時的名字"))).headers.location, `/edit/${site.slug}/review`);
    assert.ok(state(site.slug).draft);
    assert.equal((await edit(site, (form) => form.set("name", "小巷咖啡館"))).headers.location, `/done/${site.slug}?did=same`);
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
      for (const path of ["", "/review", "/preview"]) {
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
    for (const path of ["/publish", "/discard", "/restore"]) assert.equal((await get(site, `/edit/${site.slug}${path}`)).status, 404, `GET ${path}`);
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
    await post(site, `/edit/${site.slug}/discard`);
  });

  it("少了一定要有的、一列只填一半：說清楚，不存檔", async () => {
    const cases = [
      [(form) => form.set("name", "   "), "名稱一定要寫。"],
      [(form) => [0, 1, 2].forEach((line) => form.set(`hero.headline.${line}`, "")), "主標題至少要寫一行。"],
      [(form) => form.set("items.0.name", ""), "「品項」第 1 項少了名稱。不要這一項，就把這一項的每一格都清空。"],
      [(form) => form.set("items.5.text", "只有說明"), "「品項」第 6 項少了名稱。不要這一項，就把這一項的每一格都清空。"],
      [(form) => form.set("features.2.text", ""), "「特色」第 3 項少了說明。標題和說明都要寫；不要這一項，就把兩格都清空。"],
      [(form) => form.set("info.5.value", "只有內容"), "資訊第 6 列少了項目（例如「地址」）。兩格都要寫；不要這一列，就把兩格都清空。"],
      [(form) => form.set("info.5.label", "只有項目"), "資訊第 6 列少了內容。兩格都要寫；不要這一列，就把兩格都清空。"],
    ];
    for (const [change, message] of cases) {
      const response = await edit(site, change);
      assert.equal(response.status, 400, message);
      assert.deepEqual(problems(response), [message]);
    }
    assert.equal(state(site.slug).draft, null);
  });

  it("夾了看不見的字元：拿掉之後照存，但會告訴客戶", async () => {
    const response = await edit(site, (form) => form.set("tagline", "看不見\u200b的\u202e字\u0007元"));
    assert.equal(response.status, 303);
    assert.equal(response.headers.location, `/edit/${site.slug}/review?note=cleaned`);
    assert.equal(state(site.slug).draft.json.tagline, "看不見的字 元");
    const review = await get(site, response.headers.location);
    assert.ok(review.text.includes("你寫的字裡夾了看不見的字元，我們拿掉了。"));
    assert.ok(changes(review.text).some((line) => line.endsWith("「看不見的字 元」")));
    // 沒有這回事的時候不說；網址上寫別的也不說。
    assert.ok(!(await get(site, `/edit/${site.slug}/review`)).text.includes("看不見的字元"));
    assert.ok(!(await get(site, `/edit/${site.slug}/review?note=<b>`)).text.includes("<b>"));
    // 多打的空白只是整理掉，不算。
    assert.equal((await edit(site, (form) => form.set("tagline", "  前後  有空白  "))).headers.location, `/edit/${site.slug}/review`);
    assert.equal(state(site.slug).draft.json.tagline, "前後 有空白");
    await post(site, `/edit/${site.slug}/discard`);
  });

  it("表單是舊的（在別的分頁又存過一次）：不存，說明原因，畫出最新的內容", async () => {
    const page = await get(site, `/edit/${site.slug}`);
    const old = formFields(page.text, `/edit/${site.slug}`);
    assert.equal((await edit(site, (form) => form.set("name", "先存的"))).status, 303);
    old.set("name", "後存的");
    const response = await post(site, `/edit/${site.slug}`, old);
    assert.equal(response.status, 409);
    assert.match(alert(response), /這一頁打開之後，內容又被改過了/);
    assert.equal(state(site.slug).draft.json.name, "先存的");
    assert.equal(formFields(response.text, `/edit/${site.slug}`).get("name"), "先存的");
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
    await post(site, `/edit/${site.slug}/discard`);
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
    assert.ok(response.text.includes(`action="/edit/${site.slug}/discard"`));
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
    assert.equal((await post(site, `/edit/${site.slug}/discard`)).headers.location, `/done/${site.slug}?did=discarded`);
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
    assert.equal((await edit(site)).headers.location, `/done/${site.slug}?did=same`);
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
    assert.ok(done.includes(`還可以再放 ${PHOTOS_PER_SITE - 2} 張（最多留 ${PHOTOS_PER_SITE} 張、合計 6 MB，現在留著 2 張、${Math.round(used / 100_000) / 10} MB）`));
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
    const versions = { live: 3, prev: { version: 2, at: Date.UTC(2026, 0, 2, 3, 4) }, draft: null, items: "服務項目" };
    const read = async (extra) => {
      const response = donePage({ ...view, ...extra });
      return { text: await response.text(), policy: response.headers.get("content-security-policy") };
    };
    return (async () => {
      const plain = await read({ versions });
      assert.ok(plain.text.includes("上一版是 2026 年 1 月 2 日 11:04 發布的"));
      assert.ok(plain.text.includes('name="live" value="3"><input type="hidden" name="prev" value="2">'));
      assert.match(plain.policy, /script-src 'self'$/);
      const first = await read({ versions: { ...versions, prev: null } });
      assert.doesNotMatch(first.text, /回到上一版<\/button>|\/restore/);
      const drafting = await read({ versions: { ...versions, draft: { at: Date.UTC(2026, 0, 2, 3, 4) } } });
      assert.doesNotMatch(drafting.text, /<script|\/restore|data-photo-form/);
      assert.doesNotMatch(drafting.policy, /script-src/);
      assert.ok(drafting.text.includes("你有一份還沒發布的修改（2026 年 1 月 2 日 11:04 存的）"));
      // 不是建立者：就算帶了 versions、did 也什麼都不顯示。
      const guest = await read({ owner: false, versions, did: "published" });
      assert.doesNotMatch(guest.text, /修改網站|回到上一版|發布了|<form|<script/);
    })();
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
