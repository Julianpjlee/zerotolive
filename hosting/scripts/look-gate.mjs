// 樣子的自動檢查：抽很多個合規的組合，各用四種內容（完整、沒有照片、只有一點點、每欄塞滿）在桌機 1280 與手機 390 畫出來，
// 用瀏覽器實際量：沒有橫向溢出、字沒有被切掉或疊在一起、沒有空的框、顏色的對比夠、字體真的載入、沒有 <script>。
// 加了選項、規則、配色之後跑一次；不過的要嘛修樣式，要嘛在 src/look.js 的 RULES 禁掉那個組合。
//
//   NODE_PATH=/opt/node-tools/node_modules node scripts/look-gate.mjs [--count 300] [--seed 1] [--shots <資料夾>] [--only <代號的一部分>]
//
// --shots：把每個組合「完整」內容的桌機第一個畫面存成小圖，再排成一張一張的總覽（給人看的那一關）。
// 結果印在畫面上；有不過的結束碼是 1。
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalize } from "../src/content.js";
import { AXES, AXIS_IDS, compose, lookKey, optionsOf, parseKey, valid } from "../src/look.js";
import { PALETTE_IDS } from "../src/palettes.js";
import { SHOPS } from "./look-fixtures.mjs";
import { launch, open, serve, sheet, variantsOf } from "./look-lib.mjs";

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? fallback : process.argv[at + 1];
};
const COUNT = Number(arg("count", 300));
const SEED = arg("seed", "1");
const SHOTS = arg("shots", "");
const ONLY = arg("only", "");
const KEYS = arg("keys", "");
const VIEWPORTS = [
  { name: "1280", width: 1280, height: 900 },
  { name: "390", width: 390, height: 844 },
];

// 抽樣：先照平常挑樣子的方式（compose()）抽，再補到每一軸的每個選項、每個配色至少出現幾次。
function sample() {
  const picked = new Map();
  const add = (shop, look, palette) => {
    const key = lookKey(shop.content.template, look, palette);
    if (!picked.has(key) && (!ONLY || key.includes(ONLY))) picked.set(key, { key, shop, look, palette });
  };
  if (KEYS) {
    for (const key of KEYS.split(",")) {
      const parsed = parseKey(key);
      if (!parsed) throw new Error(`不合規的代號：${key}`);
      add(SHOPS.find((shop) => shop.content.template === parsed.template), parsed.look, parsed.palette);
    }
    return [...picked.values()];
  }
  for (let round = 0; picked.size < COUNT && round < COUNT * 20; round += 1) {
    const shop = SHOPS[round % SHOPS.length];
    const { look, palette } = compose(shop.content.template, `${shop.prompt}｜${SEED}｜${round}`, { photo: shop.content.template !== "portfolio", items: shop.content.items.list.length });
    add(shop, look, palette);
  }
  const seen = (axis, value) => [...picked.values()].filter((entry) => (axis === "palette" ? entry.palette : entry.look[axis]) === value && true).length;
  for (const template of ["food", "service", "portfolio"]) {
    const shops = SHOPS.filter((shop) => shop.content.template === template);
    for (const axis of [...AXIS_IDS, "palette"]) {
      for (const value of axis === "palette" ? PALETTE_IDS : optionsOf(template, axis)) {
        const have = [...picked.values()].filter((entry) => entry.shop.content.template === template && (axis === "palette" ? entry.palette : entry.look[axis]) === value).length;
        for (let round = 0, added = have; added < 3 && round < 400; round += 1) {
          const shop = shops[round % shops.length];
          const { look, palette } = compose(template, `補${axis}${value}${round}${SEED}`);
          if ((axis === "palette" ? palette : look[axis]) !== value) continue;
          const before = picked.size;
          add(shop, look, palette);
          if (picked.size > before) added += 1;
        }
      }
    }
  }
  void seen;
  return [...picked.values()];
}

// 在頁面裡量。回傳問題的清單（空的就是通過）。
function inspect() {
  const problems = [];
  const vw = document.documentElement.clientWidth;
  const say = (kind, element, detail = "") => {
    const path = [];
    for (let node = element; node && node !== document.body && path.length < 4; node = node.parentElement) path.unshift(`${node.tagName.toLowerCase()}${node.className && typeof node.className === "string" ? `.${node.className.trim().split(/\s+/).join(".")}` : ""}`);
    problems.push(`${kind}｜${path.join(" > ")}｜${detail}`);
  };
  if (document.querySelector("script")) say("script", document.querySelector("script"));
  if (document.documentElement.scrollWidth > vw + 1) say("overflow-page", document.documentElement, `${document.documentElement.scrollWidth} > ${vw}`);
  const visible = (element) => {
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const hidden = (element) => Boolean(element.closest('[aria-hidden="true"]'));
  const site = document.querySelector(".site");
  if (!site) return ["no-site"];
  // 1. 有字的元素不可以超出畫面。
  const texts = [...site.querySelectorAll("h1,h2,h3,p,li,dt,dd,a,span,figure")].filter((element) => visible(element) && !hidden(element));
  for (const element of texts) {
    // 圓形大照片是故意探出畫面的（外層有 overflow:clip，整頁不會因此左右捲，第 0 項會抓）。
    if (element.matches(".h-round .disc figure")) continue;
    const rect = element.getBoundingClientRect();
    if (rect.right > vw + 1.5 || rect.left < -1.5) say("overflow", element, `${Math.round(rect.left)}–${Math.round(rect.right)} / ${vw}`);
  }
  // 2. 不換行的字不可以比自己的框寬；標題、按鈕不可以被外層切掉。
  for (const element of site.querySelectorAll("h1,h2,h3,.button,.brand,nav a,.note,.eyebrow,.plaque,.mega,dt,dd")) {
    if (!visible(element) || hidden(element)) continue;
    const upright = getComputedStyle(element).writingMode.startsWith("vertical");
    if ((upright ? element.scrollHeight > element.clientHeight + 2 : element.scrollWidth > element.clientWidth + 2) && getComputedStyle(element).display !== "inline") say("clipped", element, `內容 ${element.scrollWidth} > 框 ${element.clientWidth}`);
    const rect = element.getBoundingClientRect();
    for (let node = element.parentElement; node && node !== site; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.overflowX === "visible" && style.overflowY === "visible" && style.clipPath === "none") continue;
      const box = node.getBoundingClientRect();
      if (rect.left < box.left - 2 || rect.right > box.right + 2 || rect.top < box.top - 2 || rect.bottom > box.bottom + 2) say("cut", element, `被 ${node.className} 切掉`);
      break;
    }
  }
  // 3. 同一區裡的文字塊不可以疊在一起。
  for (const block of site.querySelectorAll("header,section,footer")) {
    const blocks = [...block.querySelectorAll("h1,h2,h3,p,.buttons,.tags,dl,.photo")].filter((element) => visible(element) && !hidden(element) && !element.closest(".photo .stock-tag") && !element.classList.contains("stock-tag"));
    const rects = blocks.map((element) => [element, element.getBoundingClientRect()]);
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const [a, ra] = rects[i];
        const [b, rb] = rects[j];
        if (a.contains(b) || b.contains(a)) continue;
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w <= 6 || h <= 6) continue;
        // 刻意壓在照片上的那一種（標題每一行有自己的底、滿版照片）不算。
        const onPhoto = (x, y) => x.classList.contains("photo") && (y.closest(".h-overlap,.h-full") || false);
        if (onPhoto(a, b) || onPhoto(b, a)) continue;
        say("overlap", a, `和 ${b.tagName.toLowerCase()}.${b.className} 重疊 ${Math.round(w)}×${Math.round(h)}`);
      }
    }
  }
  // 4. 沒有空的框：每張照片都要載入；卡片、格子裡要有東西；每一區要有字。
  for (const image of site.querySelectorAll("img")) if (!image.complete || image.naturalWidth === 0) say("broken-image", image, image.getAttribute("src"));
  for (const figure of site.querySelectorAll(".photo")) {
    const rect = figure.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) say("tiny-photo", figure, `${Math.round(rect.width)}×${Math.round(rect.height)}`);
  }
  for (const box of site.querySelectorAll(".card,.cell,section,li")) if (visible(box) && !hidden(box) && !box.textContent.trim() && !box.querySelector("img")) say("empty", box);
  // 5. 對比：每一段字和它後面的底色。壓在照片上的字（滿版照片）不算，那裡有一層深色的漸層。
  const parse = (value) => {
    const match = /rgba?\(([^)]+)\)/.exec(value);
    if (!match) {
      const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(value);
      return srgb ? [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255, srgb[4] === undefined ? 1 : Number(srgb[4])] : null;
    }
    const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts[3] === undefined ? 1 : parts[3]];
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
  const backdrop = (element) => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none" && !node.classList.contains("h-plate") && !node.classList.contains("eyebrow") && !node.classList.contains("hero-grid")) return null;
      const color = parse(style.backgroundColor);
      if (color && color[3] > 0) {
        layers.push(color);
        if (color[3] >= 1) break;
      }
    }
    let result = [255, 255, 255, 1];
    for (const layer of layers.reverse()) result = over(layer, result);
    return result;
  };
  const lum = (color) => {
    const [r, g, b] = color.slice(0, 3).map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const walker = document.createTreeWalker(site, NodeFilter.SHOW_TEXT);
  const checked = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!node.textContent.trim() || checked.has(element) || !visible(element) || hidden(element)) continue;
    checked.add(element);
    if (element.closest(".stock-tag,.h-full,.top.over,.preview-bar")) continue;
    const style = getComputedStyle(element);
    const color = parse(style.color);
    const behind = backdrop(element);
    if (!color || !behind) continue;
    const front = over(color, behind);
    const [hi, lo] = [lum(front), lum(behind)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.02) say("contrast", element, `${ratio.toFixed(2)}（${large ? "大字要 3" : "內文要 4.5"}）「${node.textContent.trim().slice(0, 8)}」`);
  }
  // 6. 字體真的載入：標題與內文用的第一個字族都要有載好的字。
  const loaded = new Set([...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family.replace(/["']/g, "")));
  for (const selector of ["h1", ".site"]) {
    const element = document.querySelector(selector);
    const family = getComputedStyle(element).fontFamily.split(",")[0].trim().replace(/["']/g, "");
    if (!/^(system-ui|-apple-system)$/.test(family) && !loaded.has(family)) say("font", element, `${family} 沒有載入`);
  }
  // 7. 按鈕夠大（手指按得到）。
  for (const button of site.querySelectorAll(".button")) if (visible(button) && button.getBoundingClientRect().height < 43.5) say("small-button", button, `${Math.round(button.getBoundingClientRect().height)}px`);
  return problems;
}

const entries = sample();
console.log(`檢查 ${entries.length} 個組合 × 4 種內容 × ${VIEWPORTS.length} 種寬度`);
const server = await serve();
const browser = await launch();
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const failures = [];
const thumbs = [];
let done = 0;
const WORKERS = 6;
const queue = [...entries];
async function worker() {
  const contexts = await Promise.all(VIEWPORTS.map((viewport) => browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })));
  const tabs = await Promise.all(contexts.map((context) => context.newPage()));
  for (let entry = queue.shift(); entry; entry = queue.shift()) {
    const variants = variantsOf(normalize(entry.shop.content), entry.look, entry.palette);
    for (const [name, content] of Object.entries(variants)) {
      if (!content || !valid(content.template, content.look, content.palette) || lookKey(content.template, content.look, content.palette) !== entry.key) {
        failures.push({ key: entry.key, where: name, problems: ["normalize 改了樣子"] });
        continue;
      }
      const url = server.add(content);
      for (const [index, viewport] of VIEWPORTS.entries()) {
        try {
          await open(tabs[index], url);
          const problems = await tabs[index].evaluate(inspect);
          if (problems.length) failures.push({ key: entry.key, where: `${name}@${viewport.name}`, problems });
          if (SHOTS && name === "full") {
            const file = join(SHOTS, `${entry.key}@${viewport.name}.jpg`);
            await tabs[index].screenshot({ path: file, type: "jpeg", quality: 70, clip: { x: 0, y: 0, width: viewport.width, height: viewport.height } });
            if (viewport.name === "1280") thumbs.push({ file, label: entry.key.split(".").slice(1).join(" ") });
          }
        } catch (error) {
          failures.push({ key: entry.key, where: `${name}@${viewport.name}`, problems: [`error｜${String(error).slice(0, 200)}`] });
        }
      }
    }
    done += 1;
    if (done % 25 === 0) console.log(`  ${done}/${entries.length}（不過的 ${new Set(failures.map((failure) => failure.key)).size} 個組合）`);
  }
  await Promise.all(contexts.map((context) => context.close()));
}
await Promise.all(Array.from({ length: WORKERS }, worker));

if (SHOTS) {
  thumbs.sort((a, b) => a.label.localeCompare(b.label));
  for (let at = 0, n = 1; at < thumbs.length; at += 20, n += 1) await sheet(browser, thumbs.slice(at, at + 20), { columns: 5, cellWidth: 384, cellHeight: 270, out: join(SHOTS, `sheet-${String(n).padStart(2, "0")}.png`) });
}
await browser.close();
await server.close();

// 報告：先依問題的種類與出問題的選項歸類（同一個毛病通常會在很多組合出現）。
const byKind = new Map();
for (const failure of failures) {
  for (const problem of failure.problems) {
    const [kind, path] = problem.split("｜");
    const variant = /\b([hifycg]-[a-z]+)\b/.exec(path ?? "")?.[1] ?? /(top|bottom)/.exec(path ?? "")?.[1] ?? "?";
    const id = `${kind} ${variant}`;
    if (!byKind.has(id)) byKind.set(id, { count: 0, keys: new Set(), example: `${failure.key} ${failure.where}｜${problem}` });
    const group = byKind.get(id);
    group.count += 1;
    group.keys.add(failure.key);
  }
}
const failed = new Set(failures.map((failure) => failure.key));
console.log(`\n通過 ${entries.length - failed.size}／${entries.length} 個組合`);
for (const [id, group] of [...byKind.entries()].sort((a, b) => b[1].count - a[1].count)) console.log(`\n[${id}] ${group.count} 次、${group.keys.size} 個組合\n  例：${group.example}`);
if (SHOTS) writeFileSync(join(SHOTS, "failures.json"), JSON.stringify(failures, null, 1));
process.exit(failed.size ? 1 : 0);
