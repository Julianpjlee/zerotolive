import { escape } from "../html.js";
import { icon } from "../icons.js";
import { STOCK } from "../stock.js";

// 每個區塊的排法（src/site/<軸>.js）共用的零件：文字一律在這裡經過 escape()，照片與連結的網址只在這裡組。
// 排法只決定「怎麼排」，不可以自己組 src、href，也不可以自己把客戶的字放進 HTML——一律用這裡的函式。
// class 名稱只從程式裡寫死的字串組出來，不會放進任何客戶的字。

export const first = (value) => escape([...value][0] ?? "");
export const paragraphs = (value) =>
  value
    .split(/\n{2,}/)
    .map((part) => `<p>${escape(part)}</p>`)
    .join("");

// 照片。ref 只有兩種寫法（normalize() 已經檢查過，這裡再對一次，對不上就當作沒有照片）：
// - stock:<代號>　內建示意照片，檔案在 public/_z/stock/<代號>.jpg。一定帶「示意圖」標籤，
//   免得訪客以為是這家店的實際商品或作品。清單裡 kind 不是 "photo" 的（暫時的色塊）當作沒有照片。
// - upload:<32 個十六進位字元>　客戶上傳的照片，網址 /_z/photo/<代號>，沒有標籤。
// 外框（.photo）的長寬比由 CSS 決定，圖片用 object-fit:cover 填滿，所以載入前後版面不會跳動。
// width、height 是這個位置的比例；示意照片在清單裡有寫實際尺寸時用實際尺寸。
const UPLOAD = /^upload:([0-9a-f]{32})$/;
// 上傳的照片從哪個路徑拿（base）。公開的網站固定是 /_z/photo/；只有預覽頁（siteBody() 的 photoBase）會換成帶著預覽鑰匙的路徑。
// 這是每次畫頁面時由我們自己決定、一路當參數傳下來的值（不放在模組的變數裡，兩個請求不會互相影響），不是客戶的字。
export const PHOTO_BASE = "/_z/photo/";
export const PREVIEW_BASE = /^\/_z\/preview\/[0-9a-f]{64}\/photo\/$/;

export function source(ref, alt, base) {
  if (base !== PHOTO_BASE && !PREVIEW_BASE.test(base)) return null;
  if (typeof ref !== "string" || !ref) return null;
  const upload = UPLOAD.exec(ref);
  if (upload) return { src: `${base}${upload[1]}`, alt, stock: false };
  if (!ref.startsWith("stock:")) return null;
  const id = ref.slice(6);
  if (!Object.hasOwn(STOCK, id) || !/^[a-z0-9-]+$/.test(id)) return null;
  const entry = STOCK[id];
  // 還沒換成真照片的暫時色塊不放上網站：當作沒有照片，維持原本的圖案。
  if (entry.kind !== "photo") return null;
  return { src: `/_z/stock/${id}.jpg`, alt: entry.alt, stock: true, width: entry.width, height: entry.height };
}

// 回傳 <figure>；沒有照片時回傳空字串。eager：第一個畫面的照片，不延後載入。
export function photo(ref, alt, { base, width, height, eager = false, className = "" }) {
  const image = source(ref, alt, base);
  if (!image) return "";
  const w = Number.isInteger(image.width) && Number.isInteger(image.height) ? image.width : width;
  const h = Number.isInteger(image.width) && Number.isInteger(image.height) ? image.height : height;
  return `<figure class="photo${className ? ` ${className}` : ""}${image.stock ? " stock" : ""}"><img src="${escape(image.src)}" alt="${escape(image.alt)}" width="${w}" height="${h}"${
    eager ? ' fetchpriority="high"' : ' loading="lazy"'
  } decoding="async">${image.stock ? `<span class="stock-tag">示意圖</span>` : ""}</figure>`;
}

export const tags = (list) => (list.length ? `<ul class="tags">${list.map((tag) => `<li>${escape(tag)}</li>`).join("")}</ul>` : "");

// 聯絡方式只有「整個值完全符合下面其中一種寫法」才做成連結，網址由我們自己組，
// 客戶寫的網址永遠不會變成 href。對不上的一律只顯示文字（避免被拿來放釣魚網址）。
const PHONE = /^\+?\d{8,13}$/;
const EMAIL = /^[A-Za-z0-9](?:[A-Za-z0-9._+-]{0,62}[A-Za-z0-9])?@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,4}$/;
// 前綴後面一定要有冒號或 @，「line me」「ig name」這種一般句子不會被當成帳號。
const SEPARATOR = String.raw`\s*(?:[:：]\s*|(?=@))`;
const INSTAGRAM = new RegExp(`^(?:ig|instagram)${SEPARATOR}@?([A-Za-z0-9._]{3,30})$`, "i");
const LINE = new RegExp(`^line(?:\\s*id)?${SEPARATOR}(@?[A-Za-z0-9._-]{2,20})$`, "i");
// Instagram 自己的頁面，不是帳號。
const INSTAGRAM_RESERVED = new Set(["explore", "accounts", "about", "developer", "direct", "reels", "stories", "legal", "privacy", "press", "api"]);

// 標籤已經說了是 IG／LINE 的那一列，值可以只寫帳號（不必再寫一次「IG：」「LINE：」），字元的限制一樣。
const INSTAGRAM_BARE = /^@?([A-Za-z0-9._]{3,30})$/;
const LINE_BARE = /^(@?[A-Za-z0-9._-]{2,20})$/;

// 四種寫法各自的檢查。每一種都是「整個值完全符合」才回傳連結，網址一律由我們自己組。
const digitsOf = (value) => value.replace(/[\s()-]/g, "");
const KINDS = {
  tel: (value) => {
    const digits = digitsOf(value);
    return PHONE.test(digits) ? { label: "電話", text: value, href: `tel:${digits}`, action: "撥打電話" } : null;
  },
  mail: (value) => (EMAIL.test(value) && !value.includes("..") ? { label: "Email", text: value, href: `mailto:${value}`, action: "寄 Email" } : null),
  instagram: (value, bare = false) => {
    const name = (INSTAGRAM.exec(value) ?? (bare ? INSTAGRAM_BARE.exec(value) : null))?.[1];
    if (!name || /^\.|\.$|\.\./.test(name) || INSTAGRAM_RESERVED.has(name.toLowerCase())) return null;
    return { label: "IG", text: `@${name}`, href: `https://www.instagram.com/${name}/`, action: "到 IG 看看", external: true };
  },
  line: (value, bare = false) => {
    // 只寫帳號的時候，看起來是電話的不當成 LINE 的帳號（網址會連到不存在的人）。
    const id = (LINE.exec(value) ?? (bare && !PHONE.test(digitsOf(value)) ? LINE_BARE.exec(value) : null))?.[1];
    if (!id || /^@?id$/i.test(id) || !/[A-Za-z0-9]/.test(id)) return null;
    // 前面有 @ 的是官方帳號，網址寫法和個人帳號不同。
    const href = id.startsWith("@") ? `https://line.me/R/ti/p/${id}` : `https://line.me/ti/p/~${id}`;
    return { label: "LINE", text: id, href, action: "加 LINE", external: true };
  },
};

// 「聯絡方式」那一列：四種都試。
const link = (value) => KINDS.tel(value) ?? KINDS.mail(value) ?? KINDS.instagram(value) ?? KINDS.line(value);

// 哪些標籤的那一列可以做成連結（固定的這幾個，英文不分大小寫），以及各自只認哪一種寫法。
// 其他標籤（地址、營業時間……）的值就算長得像電話或 Email，也只顯示文字：「0900-1800」不會變成電話。
export const CONTACT_LABELS = {
  聯絡方式: link,
  電話: KINDS.tel,
  手機: KINDS.tel,
  line: (value) => KINDS.line(value, true),
  ig: (value) => KINDS.instagram(value, true),
  instagram: (value) => KINDS.instagram(value, true),
  email: KINDS.mail,
  信箱: KINDS.mail,
};

export const anchor = (match, text, className = "") =>
  `<a${className ? ` class="${className}"` : ""} href="${escape(match.href)}"${match.external ? ' rel="noopener noreferrer"' : ""}>${text}</a>`;

export const contactLink = (row) => {
  const key = row.label.toLowerCase();
  return Object.hasOwn(CONTACT_LABELS, key) ? CONTACT_LABELS[key](row.value) : null;
};


// ---------- 各排法共用的小零件（回傳的都是已經 escape 過的 HTML）----------

export const e = escape;
export { icon };

// 一行一個 <span>（主標題、金句：斷行是寫的人決定的）。
export const spans = (lines) => lines.map((line) => `<span>${escape(line)}</span>`).join("");

// 小標和標題講同一件事時不顯示小標。
export const eyebrow = (value, title = "") => (value && !title.includes(value) ? `<p class="eyebrow">${escape(value)}</p>` : "");

// 字的寬度：中日韓的字算 1，其他（英數、半形符號）算 0.6，大寫與特別寬的字母算 0.8。用來替大標題挑字級（class 名稱 u-<數字>），
// 因為沒有腳本，也不能寫行內樣式，只能事先把每一種長度的字級寫在 CSS 裡。
export const units = (value) => Math.max(1, Math.ceil([...value].reduce((sum, ch) => sum + (/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/.test(ch) ? 1 : /[A-Z@MWmw]/.test(ch) ? 0.8 : 0.6), 0)));
// 幾行裡最長的那一行有多寬。
export const widest = (lines) => Math.max(1, ...lines.map(units));

// 資訊列：只有標籤是聯絡方式的那幾列（CONTACT_LABELS）會做成連結；營業時間、地址寫成數字也不會被當成電話。
// 「聯絡方式」認出來之後換成 電話／Email／IG／LINE；客戶自己選了「電話」「手機」這類標籤的，照他選的。
export function info(content) {
  return `<dl class="info">${content.info
    .map((row) => {
      const match = contactLink(row);
      const label = match && row.label === "聯絡方式" ? match.label : row.label;
      return `<div><dt>${escape(label)}</dt><dd>${match ? anchor(match, escape(match.text)) : escape(row.value)}</dd></div>`;
    })
    .join("")}</dl>`;
}

// 第一個可以直接點的聯絡方式，另外做成一顆按鈕；沒有就是空字串。
export function action(content, className = "button") {
  const match = content.info.map(contactLink).find(Boolean);
  return match ? anchor(match, `${match.action}<span aria-hidden="true"> →</span>`, className) : "";
}

// 選單。key：最主要的那個連結（有聯絡區塊時是聯絡）。
export const nav = (ctx, label = "主要選單", key = true) =>
  ctx.links.length ? `<nav aria-label="${label}">${ctx.links.map(([id, text]) => `<a${key && id === ctx.key ? ' class="key"' : ""} href="#${id}">${text}</a>`).join("")}</nav>` : "";

// 第一個畫面帶去別區的連結（最多兩個）：[區塊, 文字]。
export const jumps = (ctx, className = "button") =>
  ctx.buttons.map(([id, text], index) => `<a class="${className}${index ? " ghost" : ""}" href="#${id}">${text}<span aria-hidden="true"> ${index ? "↓" : "→"}</span></a>`).join("\n");

export const credit = (ctx) => `<p class="credit">用 <a href="${escape(ctx.home)}">ZeroToLive</a> 免費建立</p>`;

// 三個放照片的位置。size 是那個位置的比例（外框的長寬比由 CSS 決定）。沒有照片時回傳空字串（相簿是空陣列）。
export const heroShot = (ctx, size, className = "") => photo(ctx.content.photos.hero, `${ctx.content.name}的照片`, { ...size, base: ctx.base, eager: true, className });
export const storyShot = (ctx, size, className = "") => photo(ctx.content.photos.story, `${ctx.content.name}的故事照片`, { ...size, base: ctx.base, className });
export const galleryShots = (ctx, size = { width: 900, height: 900 }) =>
  ctx.content.photos.gallery.map((ref, index) => photo(ref, `${ctx.content.name}${ctx.galleryAlt} ${index + 1}`, { ...size, base: ctx.base })).filter(Boolean);
// 品項的照片只會是客戶上傳的（normalize() 不讓示意照片放在品項上）。
export const itemShot = (ctx, item, size, className = "") => photo(item.photo, item.name, { ...size, base: ctx.base, className });

// 區塊的標題（小標、標題、說明）。
export const heading = (block, id) => `<div class="heading">
${eyebrow(block.eyebrow, block.title)}
<h2 id="${id}">${escape(block.title)}</h2>
${block.lead ? `<p class="lead">${escape(block.lead)}</p>` : ""}
</div>`;
