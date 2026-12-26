import { STYLES } from "./styles.js";
import { CONTACT_LABELS, galleryShots, PHOTO_BASE, PREVIEW_BASE } from "./site/parts.js";
import * as vertical from "./site/vertical.js";
import * as night from "./site/night.js";
import * as pop from "./site/pop.js";
import * as ticket from "./site/ticket.js";
import * as calm from "./site/calm.js";
import * as index from "./site/index.js";
import * as wall from "./site/wall.js";

// 客戶網站的 HTML。版面全部固定在 src/site/<風格>.js（每個風格一個檔案：ORDER、render()、CSS），
// 客戶與 AI 只能提供文字、從清單選風格、配色、圖示與照片。
// 文字的 escape、照片的網址、聯絡方式的連結都只在 src/site/parts.js 做，風格的檔案只決定怎麼排。
export const MODULES = { vertical, night, pop, ticket, calm, index, wall };

export { CONTACT_LABELS };

// 每個版型對各區塊的叫法（選單上的字）。修改表單用同一套（src/edit.js 的 WORDS）。
export const LABELS = {
  food: { features: "特色", items: "品項", gallery: "照片", story: "故事", contact: "來店資訊" },
  service: { items: "服務項目", gallery: "照片", features: "特色", story: "關於我們", contact: "聯絡" },
  portfolio: { gallery: "作品", items: "接案項目", story: "關於我", features: "合作方式", contact: "聯絡" },
};

// 第一個畫面帶去別區的連結上寫的字。
const BUTTONS = {
  food: { items: "看看賣什麼", contact: "怎麼找到我們" },
  service: { items: "看服務項目", contact: "聯絡我們" },
  portfolio: { gallery: "看作品", items: "看接案項目", contact: "找我聊聊" },
};

// 照片區：只放客戶自己上傳的照片（normalize() 不讓示意照片進來）。
const GALLERY = {
  food: { title: "店內照片", alt: "的相簿照片" },
  service: { title: "實際照片", alt: "的相簿照片" },
  portfolio: { title: "作品", alt: "的作品" },
};

// 回傳 <body> 內的 HTML。content 必須先經過 normalize()。
// photoBase：預覽頁才給，格式固定是 /_z/preview/<64 個十六進位字元>/photo/；其他寫法一律當作沒給。
export function siteBody(content, home, { photoBase = "" } = {}) {
  const base = typeof photoBase === "string" && PREVIEW_BASE.test(photoBase) ? photoBase : PHOTO_BASE;
  const style = Object.hasOwn(STYLES, content.style) && STYLES[content.style].template === content.template ? content.style : null;
  if (!style) return "";
  const module = MODULES[style];
  const labels = LABELS[content.template];
  // words：這個版型對各區塊的叫法；區塊沒有寫標題時就用它。
  const ctx = { content, home, base, words: labels, galleryAlt: GALLERY[content.template].alt, galleryTitle: GALLERY[content.template].title };
  // 哪幾區有東西可以放。沒有的整區不出現（不留空的框），選單也不列。
  // 只有客戶給了資料才有聯絡區塊；沒有資料時不放「歡迎聯絡」這種落空的邀請。
  ctx.has = {
    features: content.features.list.length > 0,
    items: content.items.list.length > 0,
    gallery: galleryShots(ctx).length > 0,
    story: Boolean(content.story.text),
    contact: content.info.length > 0,
  };
  const order = module.ORDER.filter((id) => ctx.has[id]);
  ctx.links = order.map((id) => [id, labels[id]]);
  // 個人作品有作品照片時，第一個連結帶去作品。
  const targets = content.template === "portfolio" && ctx.has.gallery ? ["gallery", "contact"] : ["items", "contact"];
  ctx.buttons = targets.filter((id) => ctx.has[id]).map((id) => [id, BUTTONS[content.template][id]]);
  // key：選單裡最主要的那個連結。有聯絡區塊時是聯絡，沒有時是這個版型最主要的那一區。
  ctx.key = ctx.has.contact ? "contact" : (ctx.buttons[0]?.[0] ?? order[0]);
  const blocks = module.render(ctx);
  return `<div class="site s-${style} t-${content.template} p-${content.palette}">
${blocks.header}
<main>
${blocks.hero}
${order.map((id) => blocks[id]).join("\n")}
</main>
${blocks.footer}
</div>`;
}
