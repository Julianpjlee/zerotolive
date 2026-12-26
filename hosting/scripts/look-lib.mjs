// scripts/look-gate.mjs 與 scripts/look-wall.mjs 共用：不經過 wrangler，直接用 src/ 的函式開一個小伺服器把網站畫出來，
// 再用 Playwright（Chromium）開。只在開發時用，不在 Worker 裡。
//
// 需要：NODE_PATH=/opt/node-tools/node_modules（playwright）、python3 與 Pillow（畫「客戶上傳的照片」的替身）。
// 字體從 Google Fonts 載入，所以 Chromium 要走代理（HTTPS_PROXY）。
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LIMITS, normalize } from "../src/content.js";
import { sitePage } from "../src/pages.js";
import { siteCssFor } from "../src/site-css.js";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");

// 「客戶上傳的照片」的替身：用 Pillow 畫的抽象色塊（不是任何人的作品，也不下載任何東西）。
const UPLOADS = join(tmpdir(), "zl-look-uploads");
export const upload = (n) => `upload:${String(n).padStart(32, "0")}`;
function ensureUploads() {
  if (existsSync(join(UPLOADS, "8.jpg"))) return;
  mkdirSync(UPLOADS, { recursive: true });
  execFileSync("python3", [
    "-c",
    `
import random, sys
from PIL import Image, ImageDraw
out = sys.argv[1]
palettes = [("#e8dcc8","#c4513a","#2f4858"),("#dfe7e2","#3f6f5a","#e0a84a"),("#f1e4e4","#8c3b55","#2b2d42"),("#e6e2f0","#5a4fcf","#f08a5d"),("#f4efe2","#1f1f1f","#d8a31a"),("#d9e6ef","#1f5f8b","#e85d4a"),("#efe9dc","#6b7a3a","#b5532c"),("#ece6e0","#3a3a5a","#c9a227")]
for n in range(1, 9):
    random.seed(n * 97)
    bg, a, b = palettes[n - 1]
    w, h = (1200, 900) if n % 3 == 0 else (900, 1200) if n % 3 == 1 else (1000, 1000)
    im = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(im)
    for i in range(5):
        x, y, r = random.randint(0, w), random.randint(0, h), random.randint(w // 8, w // 3)
        c = [a, b][i % 2]
        if i % 3 == 0: d.rectangle([x - r, y - r // 2, x + r, y + r // 2], fill=c)
        elif i % 3 == 1: d.ellipse([x - r, y - r, x + r, y + r], fill=c)
        else: d.polygon([(x, y - r), (x + r, y + r), (x - r, y + r)], fill=c)
    for i in range(6):
        y = random.randint(0, h)
        d.line([(0, y), (w, y + random.randint(-200, 200))], fill=bg, width=random.randint(4, 18))
    im.save(f"{out}/{n}.jpg", quality=82)
`,
    UPLOADS,
  ]);
}

// 把上限那麼長的字塞進去：中英混排，也有一整串不會斷的字。
const long = (length) => [..."滿版測試Wide字MAX".repeat(20)].slice(0, length).join("");

// 同一家店的四種內容：完整（生成時的樣子）、沒有照片、只有一點點、每一欄都塞到上限。
export function variantsOf(base, look, palette) {
  const { template } = base;
  const stock = template === "portfolio" ? { hero: "", story: "", gallery: [1, 2, 3, 4].map(upload) } : { hero: `stock:${template}-1`, story: `stock:${template}-2`, gallery: [] };
  const head = (block) => ({ eyebrow: long(LIMITS[block].eyebrow), title: long(LIMITS[block].title), lead: long(LIMITS[block].lead) });
  const wear = (content) => normalize({ ...content, look, palette });
  return {
    full: wear({ ...base, photos: stock }),
    nophoto: wear({ ...base, photos: { hero: "", story: "", gallery: [] } }),
    sparse: wear({ template, name: base.name, hero: { headline: [base.hero.headline[0]] }, items: { list: [{ name: base.items.list[0].name }] }, photos: template === "portfolio" ? {} : { hero: stock.hero } }),
    max: wear({
      template,
      name: long(LIMITS.name),
      tagline: long(LIMITS.tagline),
      hero: { eyebrow: long(LIMITS.hero.eyebrow), headline: [1, 2, 3].map(() => long(LIMITS.hero.line)), lead: long(LIMITS.hero.lead) },
      features: { ...head("features"), list: [1, 2, 3].map(() => ({ title: long(LIMITS.features.rowTitle), text: long(LIMITS.features.rowText) })) },
      items: { ...head("items"), list: [1, 2, 3, 4, 5, 6].map((n) => ({ name: long(LIMITS.items.name), icon: "cup", note: long(LIMITS.items.note), text: long(LIMITS.items.text), tags: [1, 2, 3].map(() => long(LIMITS.items.tag)), photo: n === 2 ? upload(7) : "" })) },
      story: { eyebrow: long(LIMITS.story.eyebrow), title: long(LIMITS.story.title), quote: [1, 2, 3].map(() => long(LIMITS.story.line)), text: `${long(200)}\n\n${long(118)}` },
      info: [1, 2, 3, 4, 5, 6].map(() => ({ label: long(LIMITS.info.label), value: long(LIMITS.info.value) })),
      contact: { title: long(LIMITS.contact.title), text: long(LIMITS.contact.text) },
      photos: template === "portfolio" ? { gallery: [1, 2, 3, 4, 5, 6].map(upload) } : { hero: upload(8), story: upload(5), gallery: [1, 2, 3, 4, 5, 6].map(upload) },
    }),
  };
}

// 小伺服器：/p/<編號> 是登記過的內容畫出來的網站；樣式、示意照片、上傳照片的替身照 Worker 的網址給。
export async function serve() {
  ensureUploads();
  const pages = new Map();
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const send = (status, type, body, extra = {}) => {
      response.writeHead(status, { "content-type": type, ...extra });
      response.end(body);
    };
    if (pathname.startsWith("/p/")) {
      const content = pages.get(pathname.slice(3));
      if (!content) return send(404, "text/plain", "no page");
      const page = sitePage(content, "http://localhost");
      return send(200, "text/html; charset=utf-8", await page.text(), { "content-security-policy": page.headers.get("content-security-policy") });
    }
    if (pathname.startsWith("/_z/site-")) {
      const sheet = siteCssFor(pathname);
      return sheet ? send(200, "text/css; charset=utf-8", sheet.css, { "cache-control": "max-age=3600" }) : send(404, "text/plain", "no css");
    }
    const stock = /^\/_z\/stock\/([a-z0-9-]+)\.jpg$/.exec(pathname);
    if (stock) return send(200, "image/jpeg", readFileSync(join(here, "../public/_z/stock", `${stock[1]}.jpg`)), { "cache-control": "max-age=3600" });
    const photo = /^\/_z\/photo\/0{31}([1-8])$/.exec(pathname);
    if (photo) return send(200, "image/jpeg", readFileSync(join(UPLOADS, `${photo[1]}.jpg`)), { "cache-control": "max-age=3600" });
    if (pathname === "/_z/icon.svg") return send(200, "image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg"/>`);
    return send(404, "text/plain", "not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let serial = 0;
  return {
    origin,
    add(content) {
      serial += 1;
      pages.set(String(serial), content);
      return `${origin}/p/${serial}`;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export async function launch() {
  return chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1,*.localhost" } : undefined });
}

// 開一頁，等字體與圖片都好了（延後載入的圖片要捲到才會載，所以一路捲到底再回來；不用平滑捲動）。
export async function open(page, url) {
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = "auto";
    for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    await document.fonts.ready;
    // 延後載入的圖片如果沒有被畫出來（例如被收起來）就永遠不會載，所以只等畫面上有的，而且最多等幾秒。
    // 偶爾有一張沒載到（同時開很多頁的時候）：再要一次。
    for (const image of document.images) if (image.complete && image.naturalWidth === 0 && image.getClientRects().length > 0) image.src = `${image.src}`;
    const shown = [...document.images].filter((image) => image.getClientRects().length > 0);
    await Promise.race([Promise.all(shown.map((image) => (image.complete ? null : new Promise((resolve) => ((image.onload = resolve), (image.onerror = resolve)))))), new Promise((resolve) => setTimeout(resolve, 5000))]);
  });
}

// 把很多張小圖排成一張大圖（用瀏覽器排版再截圖）。cells：[{ file, label }]。
export async function sheet(browser, cells, { columns, cellWidth, cellHeight, out, title = "", gap = 12, label = true }) {
  const page = await browser.newPage({ viewport: { width: columns * (cellWidth + gap) + gap, height: 800 } });
  const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#eceae4;font-family:system-ui,"Noto Sans TC","Noto Sans CJK TC",sans-serif;color:#18181b}
h1{font-size:22px;margin:0;padding:${gap + 4}px ${gap}px 4px}
.grid{display:grid;grid-template-columns:repeat(${columns},${cellWidth}px);gap:${gap}px;padding:${gap}px}
figure{margin:0;background:#fff;box-shadow:0 0 0 1px #d4d2cb}
img{display:block;width:${cellWidth}px;height:${cellHeight}px;object-fit:cover;object-position:top}
figcaption{font-size:11px;line-height:1.35;padding:4px 6px;height:${label ? 34 : 0}px;overflow:hidden;color:#52525b;${label ? "" : "display:none"}}
</style>${title ? `<h1>${title}</h1>` : ""}<div class="grid">${cells
    .map((cell) => `<figure><img src="data:image/jpeg;base64,${readFileSync(cell.file).toString("base64")}"><figcaption>${cell.label ?? ""}</figcaption></figure>`)
    .join("")}</div>`;
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: out, fullPage: true });
  await page.close();
}
