// 「一百家店一百個樣子」的總覽圖：拿 scripts/look-fixtures.mjs 的假想店家，每一家照 generate() 的方式
// （compose(版型, 客戶的話, 這份內容有什麼)）組一個樣子，畫出來、截第一個畫面、排成一面牆。
// 店家與文案是示範用的假資料，不是系統生成的結果；樣子是系統真的會挑的。不放進 Worker。
//
//   NODE_PATH=/opt/node-tools/node_modules node scripts/look-wall.mjs --out <資料夾> [--picks 3,17,42,...] [--prefix v7]
//
// 產出：<prefix>-wall-100-desktop.png（10×10）、<prefix>-wall-100-mobile.png（20×5）、<prefix>-wall-food-30.png（6×5）；
// 有 --picks（牆上的編號，從 1 開始，最多八個）時再加 <prefix>-picks-desktop.png（兩排四個）與前四個的整頁長圖
// <prefix>-pick-<n>-desktop.png／-mobile.png。編號印在每一格下面。
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize } from "../src/content.js";
import { compose, describe, lookKey } from "../src/look.js";
import { FOOD, PORTFOLIO, SERVICE } from "./look-fixtures.mjs";
import { launch, open, serve, sheet, variantsOf } from "./look-lib.mjs";

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? process.argv[index + 1] : fallback;
};
const OUT = arg("out", "");
const PREFIX = arg("prefix", "v7");
const PICKS = arg("picks", "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 8);
if (!OUT) {
  console.error("要給 --out <資料夾>");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const work = join(tmpdir(), "zl-look-wall");
mkdirSync(work, { recursive: true });

// 一百家：餐飲 50、服務業 30、個人作品 20（差不多是小店家實際的比例）。假想店家不夠一百家，所以同一家會出現幾次，
// 每次在客戶的話後面接一個分店編號，當成另一家寫了差不多的話的店。
const MIX = [
  ["food", FOOD, 50],
  ["service", SERVICE, 30],
  ["portfolio", PORTFOLIO, 20],
];
const shops = [];
for (const [template, list, total] of MIX) {
  for (let index = 0; index < total; index += 1) {
    const shop = list[index % list.length];
    const round = Math.floor(index / list.length);
    const prompt = round ? `${shop.prompt}（${round + 1} 店）` : shop.prompt;
    const base = normalize(shop.content);
    const picked = compose(template, prompt, { photo: template !== "portfolio", items: base.items.list.length });
    shops.push({ template, prompt, content: variantsOf(base, picked.look, picked.palette).full, key: lookKey(template, picked.look, picked.palette), words: describe(picked.look, picked.palette) });
  }
}
// 三種版型混著排（固定的順序）：每十格裡五家餐飲、三家服務、兩家個人。
const lanes = Object.fromEntries(MIX.map(([template]) => [template, shops.filter((shop) => shop.template === template)]));
const PATTERN = ["food", "service", "food", "portfolio", "food", "service", "food", "portfolio", "service", "food"];
const wall = Array.from({ length: 100 }, (_, index) => lanes[PATTERN[index % 10]].shift());

const server = await serve();
const browser = await launch();
const VIEWS = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } };
const queue = wall.map((shop, index) => ({ shop, index }));
async function worker() {
  const tabs = {};
  for (const [name, viewport] of Object.entries(VIEWS)) tabs[name] = await (await browser.newContext({ viewport })).newPage();
  for (let job = queue.shift(); job; job = queue.shift()) {
    const { shop, index } = job;
    shop.url = server.add(shop.content);
    shop.files = {};
    for (const [name, viewport] of Object.entries(VIEWS)) {
      await open(tabs[name], shop.url);
      shop.files[name] = join(work, `${index + 1}-${name}.jpg`);
      await tabs[name].screenshot({ path: shop.files[name], type: "jpeg", quality: 82, clip: { x: 0, y: 0, ...viewport } });
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

const cells = (list, view, label) => list.map((shop) => ({ file: shop.files[view], label: label(shop) }));
const number = (shop) => wall.indexOf(shop) + 1;
await sheet(browser, cells(wall, "desktop", (shop) => `${number(shop)}　${shop.content.name}｜${shop.words}`), { columns: 10, cellWidth: 288, cellHeight: 202, out: join(OUT, `${PREFIX}-wall-100-desktop.png`), gap: 10 });
await sheet(browser, cells(wall, "mobile", (shop) => `${number(shop)}　${shop.content.name}`), { columns: 20, cellWidth: 140, cellHeight: 303, out: join(OUT, `${PREFIX}-wall-100-mobile.png`), gap: 8 });
const food = wall.filter((shop) => shop.template === "food").slice(0, 30);
await sheet(browser, cells(food, "desktop", (shop) => `${number(shop)}　${shop.content.name}｜${shop.words}`), { columns: 6, cellWidth: 480, cellHeight: 338, out: join(OUT, `${PREFIX}-wall-food-30.png`), gap: 12 });

if (PICKS.length) {
  const picks = PICKS.map((n) => wall[n - 1]).filter(Boolean);
  await sheet(browser, cells(picks, "desktop", (shop) => `${number(shop)}　${shop.content.name}｜${shop.words}`), { columns: 4, cellWidth: 720, cellHeight: 506, out: join(OUT, `${PREFIX}-picks-desktop.png`), gap: 14 });
  for (const [at, shop] of picks.slice(0, 4).entries()) {
    for (const [name, viewport] of Object.entries(VIEWS)) {
      const page = await (await browser.newContext({ viewport })).newPage();
      await open(page, shop.url);
      await page.screenshot({ path: join(OUT, `${PREFIX}-pick-${at + 1}-${name}.png`), fullPage: true });
      await page.context().close();
    }
  }
}
await browser.close();
await server.close();

// 這一百家撞了多少：第一眼（開頭＋品項＋字體＋配色）一樣的有幾家。
const glance = new Map();
for (const shop of wall) {
  const { look, palette } = shop.content;
  const key = [shop.template, look.hero, look.items, look.type, palette].join(".");
  glance.set(key, (glance.get(key) ?? 0) + 1);
}
console.log(`100 家：整個樣子不一樣的 ${new Set(wall.map((shop) => shop.key)).size} 個；第一眼不一樣的 ${glance.size} 個`);
for (const [index, shop] of wall.entries()) console.log(`${String(index + 1).padStart(3)} ${shop.template.padEnd(9)} ${shop.content.name}｜${shop.words}｜${shop.key}`);
