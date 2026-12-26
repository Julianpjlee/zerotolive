import { escape } from "./html.js";
import { icon } from "./icons.js";
import { STOCK } from "./stock.js";

// 客戶網站的版面全部固定在這個檔案與 site-css.js，客戶與 AI 只能提供文字、從清單選圖示與照片。
// 圖案都是自己畫的 SVG 與 CSS；照片只有內建的示意照片與客戶自己上傳的，網址由我們自己組。
// 每個放照片的位置在沒有照片時都維持原本的設計。三種版型的區塊順序與長相刻意不同。
// class 名稱只從這個檔案裡寫死的字串組出來，不會放進任何客戶的字。

const first = (value) => escape([...value][0] ?? "");
const paragraphs = (value) =>
  value
    .split(/\n{2,}/)
    .map((part) => `<p>${escape(part)}</p>`)
    .join("");

// 小標和標題講同一件事時不顯示小標。
const eyebrow = (value, title = "") => (value && !title.includes(value) ? `<p class="eyebrow">${escape(value)}</p>` : "");

const heading = (block, id) => `<div class="heading">
${eyebrow(block.eyebrow, block.title)}
<h2 id="${id}">${escape(block.title)}</h2>
${block.lead ? `<p class="lead">${escape(block.lead)}</p>` : ""}
</div>`;

// 照片。ref 只有兩種寫法（normalize() 已經檢查過，這裡再對一次，對不上就當作沒有照片）：
// - stock:<代號>　內建示意照片，檔案在 public/_z/stock/<代號>.jpg。一定帶「示意圖」標籤，
//   免得訪客以為是這家店的實際商品或作品。清單裡 kind 不是 "photo" 的（暫時的色塊）當作沒有照片。
// - upload:<32 個十六進位字元>　客戶上傳的照片，網址 /_z/photo/<代號>，沒有標籤。
// 外框（.photo）的長寬比由 CSS 決定，圖片用 object-fit:cover 填滿，所以載入前後版面不會跳動。
// width、height 是這個位置的比例；示意照片在清單裡有寫實際尺寸時用實際尺寸。
const UPLOAD = /^upload:([0-9a-f]{32})$/;
// 上傳的照片從哪個路徑拿（base）。公開的網站固定是 /_z/photo/；只有預覽頁（siteBody() 的 photoBase）會換成帶著預覽鑰匙的路徑。
// 這是每次畫頁面時由我們自己決定、一路當參數傳下來的值（不放在模組的變數裡，兩個請求不會互相影響），不是客戶的字。
const PHOTO_BASE = "/_z/photo/";
const PREVIEW_BASE = /^\/_z\/preview\/[0-9a-f]{64}\/photo\/$/;

function source(ref, alt, base) {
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
function photo(ref, alt, { base, width, height, eager = false, className = "" }) {
  const image = source(ref, alt, base);
  if (!image) return "";
  const w = Number.isInteger(image.width) && Number.isInteger(image.height) ? image.width : width;
  const h = Number.isInteger(image.width) && Number.isInteger(image.height) ? image.height : height;
  return `<figure class="photo${className ? ` ${className}` : ""}${image.stock ? " stock" : ""}"><img src="${escape(image.src)}" alt="${escape(image.alt)}" width="${w}" height="${h}"${
    eager ? ' fetchpriority="high"' : ' loading="lazy"'
  } decoding="async">${image.stock ? `<span class="stock-tag">示意圖</span>` : ""}</figure>`;
}

const tags = (list) => (list.length ? `<ul class="tags">${list.map((tag) => `<li>${escape(tag)}</li>`).join("")}</ul>` : "");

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

const anchor = (match, text, className = "") =>
  `<a${className ? ` class="${className}"` : ""} href="${escape(match.href)}"${match.external ? ' rel="noopener noreferrer"' : ""}>${text}</a>`;

const contactLink = (row) => {
  const key = row.label.toLowerCase();
  return Object.hasOwn(CONTACT_LABELS, key) ? CONTACT_LABELS[key](row.value) : null;
};

function info(content) {
  return `<dl class="info">${content.info
    .map((row) => {
      // 只有標籤是聯絡方式的那幾列（CONTACT_LABELS）會做成連結；營業時間、地址寫成數字也不會被當成電話。
      // 「聯絡方式」認出來之後換成 電話／Email／IG／LINE；客戶自己選了「電話」「手機」這類標籤的，照他選的。
      const match = contactLink(row);
      const label = match && row.label === "聯絡方式" ? match.label : row.label;
      return `<div><dt>${escape(label)}</dt><dd>${match ? anchor(match, escape(match.text)) : escape(row.value)}</dd></div>`;
    })
    .join("")}</dl>`;
}

// key：手機上唯一留在右上角的那個連結（桌機上加粗）。有聯絡區塊時是聯絡，沒有時是這個版型最主要的那一區。
function header(content, links, key) {
  return `<header class="top">
<div class="wrap">
<a class="brand" href="#top"><span class="mark" aria-hidden="true">${first(content.name)}</span><span class="brand-name">${escape(content.name)}</span></a>
<nav aria-label="主要選單">${links.map(([id, label]) => `<a${id === key ? ' class="key"' : ""} href="#${id}">${label}</a>`).join("")}</nav>
</div>
</header>`;
}

function hero(content, art, buttons, shot) {
  const { headline, lead } = content.hero;
  const [primary, secondary] = buttons;
  return `<section class="hero${art ? "" : " solo"}${shot ? " has-photo" : ""}" id="top">
<div class="wrap">
<div class="hero-text">
${eyebrow(content.hero.eyebrow)}
<h1>${headline.map((line) => `<span>${escape(line)}</span>`).join("")}</h1>
${lead ? `<p class="lead">${escape(lead)}</p>` : ""}
${
  primary
    ? `<p class="buttons">
<a class="button" href="#${primary[0]}">${primary[1]}<span aria-hidden="true"> →</span></a>
${secondary ? `<a class="button ghost" href="#${secondary[0]}">${secondary[1]}</a>` : ""}
</p>`
    : ""
}
</div>
${art}
</div>
</section>`;
}

function features(content) {
  const { list } = content.features;
  if (!list.length) return "";
  // 餐飲用粗線分欄，不放編號。
  const numbered = content.template !== "food";
  return `<section class="features" aria-labelledby="features">
<div class="wrap">
${heading(content.features, "features")}
<ol class="feature-list count-${list.length}">${list
    .map(
      (item, index) => `<li>
${numbered ? `<span class="number" aria-hidden="true">0${index + 1}</span>` : ""}
<div><h3>${escape(item.title)}</h3>
<p>${escape(item.text)}</p></div>
</li>`,
    )
    .join("")}</ol>
</div>
</section>`;
}

// 說明、備註、標籤都可以是空的：只有名稱時版面一樣成立。
const itemText = (item) => `<h3>${escape(item.name)}</h3>
${item.note ? `<p class="note">${escape(item.note)}</p>` : ""}
${item.text ? `<p class="text">${escape(item.text)}</p>` : ""}
${tags(item.tags)}`;

// 品項的照片只會是客戶上傳的（normalize() 不讓示意照片放在品項上）。
// shots：這一區有沒有任何一項有照片。有的話整區改成「上面一張圖」的排法，
// 沒有照片的那幾項在同一個位置放同樣大小的色塊與圖示，整排才會對齊。
const itemPhoto = (item, base, size, className = "") => photo(item.photo, item.name, { ...size, base, className });

const ITEM = {
  // 餐飲：拱形色塊加圖示；沒有合適的圖示就放名稱的第一個字。有照片時照片填滿拱形。
  food: (item, base) => {
    const shot = itemPhoto(item, base, { width: 600, height: 720 });
    return `<li class="card">
${
  shot
    ? `<div class="tile has-photo">${shot}</div>`
    : `<div class="tile" aria-hidden="true">${item.icon ? icon(item.icon) : `<span class="initial">${first(item.name)}</span>`}</div>`
}
<div class="card-body">${itemText(item)}</div>
</li>`;
  },
  // 服務業：一格一項，上面是圖示；有照片時上面是一張橫的照片。
  // 同一區有的有照片、有的沒有：沒有的那幾項加上 no-photo，桌機放一塊同樣大小的色塊，
  // 平板與手機退回原本的小圖示（整片空白的色塊在窄螢幕上太佔位置）。
  // solo：前後湊不成一對的那張照片，平板上單獨佔一整列（見 items()）。
  service: (item, base, index, shots, solo) => {
    const mark = item.icon ? icon(item.icon) : `0${index + 1}`;
    const shot = shots ? itemPhoto(item, base, { width: 900, height: 600 }, "shot") : "";
    return `<li class="row${shots && !shot ? " no-photo" : ""}${solo ? " solo" : ""}">
${shots ? shot || `<div class="shot blank" aria-hidden="true">${mark}</div>` : `<span class="badge" aria-hidden="true">${mark}</span>`}
<div class="row-body">${itemText(item)}</div>
</li>`;
  },
  // 個人作品：大數字加一小塊圖樣；有照片時圖樣換成一張大圖。
  portfolio: (item, base, index, shots, solo) => {
    const pattern = `pattern-${(index % 3) + 1}`;
    const shot = shots ? itemPhoto(item, base, { width: 900, height: 675 }, "shot") : "";
    return `<li class="row${shots && !shot ? " no-photo" : ""}${solo ? " solo" : ""}">
${shots ? shot || `<div class="shot blank ${pattern}" aria-hidden="true">${item.icon ? icon(item.icon) : ""}</div>` : ""}
<span class="number" aria-hidden="true">0${index + 1}</span>
${shots ? "" : `<span class="badge ${pattern}" aria-hidden="true">${item.icon ? icon(item.icon) : ""}</span>`}
<div class="row-body">${itemText(item)}</div>
</li>`;
  },
};

function items(content, base) {
  const { list } = content.items;
  if (!list.length) return "";
  const has = list.map((item) => Boolean(source(item.photo, "", base)));
  const shots = has.includes(true);
  // 兩欄的排法裡，沒有照片的項目自己佔一列，有照片的兩兩一排；
  // 連續幾張照片是單數時，最後一張湊不成對，標成 solo 讓它佔滿一列。
  let run = 0;
  const solo = has.map((photo, index) => {
    run = photo ? run + 1 : 0;
    return photo && !has[index + 1] && run % 2 === 1;
  });
  return `<section class="items" aria-labelledby="items">
<div class="wrap">
${heading(content.items, "items")}
<ol class="item-list count-${list.length}${shots ? " has-photos" : ""}">${list.map((item, index) => ITEM[content.template](item, base, index, shots, solo[index])).join("")}</ol>
</div>
</section>`;
}

// 照片區：只放客戶自己上傳的照片（normalize() 不讓示意照片進來）。
// 餐飲是「店內照片」，服務業是「實際照片」；個人作品是「作品」，緊接在第一個畫面後面，是那個版型的主角。
const GALLERY = {
  food: { title: "店內照片", alt: "的相簿照片" },
  service: { title: "實際照片", alt: "的相簿照片" },
  portfolio: { title: "作品", alt: "的作品" },
};

function gallery(content, base) {
  const { title, alt } = GALLERY[content.template];
  const shots = content.photos.gallery
    .map((ref, index) => photo(ref, `${content.name}${alt} ${index + 1}`, index === 0 ? { base, width: 1200, height: 900 } : { base, width: 800, height: 600 }))
    .filter(Boolean);
  if (!shots.length) return "";
  return `<section class="gallery" aria-labelledby="gallery">
<div class="wrap">
<div class="heading"><h2 id="gallery">${title}</h2></div>
<ul class="shots count-${shots.length}">${shots.map((shot) => `<li>${shot}</li>`).join("")}</ul>
</div>
</section>`;
}

function story(content, base) {
  const { title, quote, text } = content.story;
  if (!text) return "";
  // 個人作品不放金句，改成一段大字。
  const showQuote = quote.length > 0 && content.template !== "portfolio";
  const shot = photo(content.photos.story, `${content.name}的故事照片`, { base, width: 960, height: 1200 });
  const body = `${showQuote ? `<div class="quote"><p>${quote.map((line) => `<span>${escape(line)}</span>`).join("")}</p></div>` : ""}
<div class="story-text">
${eyebrow(content.story.eyebrow, title)}
<h2 id="story">${escape(title)}</h2>
<div class="prose">${paragraphs(text)}</div>
</div>`;
  // 有照片時：照片一欄、文字一欄，金句併進文字那一欄。沒有照片時和原本完全一樣。
  return `<section class="story${showQuote ? "" : " plain"}${shot ? " has-photo" : ""}" aria-labelledby="story">
<div class="wrap">
${shot ? `<div class="story-photo">${shot}</div>\n<div class="story-main">\n${body}\n</div>` : body}
</div>
</section>`;
}

// 只有客戶給了資料才有這一區；沒有資料時不放「歡迎聯絡」這種落空的邀請。
function contact(content) {
  if (!content.info.length) return "";
  const { title, text } = content.contact;
  // 第一個可以直接點的聯絡方式，另外做成一顆按鈕。
  const action = content.info.map(contactLink).find(Boolean);
  return `<section class="contact" aria-labelledby="contact">
<div class="wrap">
<div class="contact-box">
<div class="contact-text">
<h2 id="contact">${escape(title || "聯絡資訊")}</h2>
${text ? `<p>${escape(text)}</p>` : ""}
${action ? `<p class="buttons">${anchor(action, `${action.action}<span aria-hidden="true"> →</span>`, "button")}</p>` : ""}
</div>
${info(content)}
</div>
</div>
</section>`;
}

// 聯絡資料只放在聯絡區塊，頁尾不再重複一次。
function footer(content, links, home) {
  return `<footer class="bottom">
<div class="wrap">
<div class="bottom-grid">
<p class="brand"><span class="mark" aria-hidden="true">${first(content.name)}</span><span class="brand-name">${escape(content.name)}</span></p>
${links.length ? `<nav aria-label="頁尾選單">${links.map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}</nav>` : ""}
</div>
<p class="credit">用 <a href="${escape(home)}">ZeroToLive</a> 免費建立</p>
</div>
</footer>`;
}

export const LABELS = {
  food: { features: "特色", items: "品項", gallery: "照片", story: "故事", contact: "來店資訊" },
  service: { items: "服務項目", gallery: "照片", features: "特色", story: "關於我們", contact: "聯絡" },
  portfolio: { gallery: "作品", items: "接案項目", story: "關於我", features: "合作方式", contact: "聯絡" },
};

// 第一個畫面的兩顆按鈕：帶去品項與聯絡區塊。
const BUTTONS = {
  food: { items: "看看賣什麼", contact: "怎麼找到我們" },
  service: { items: "看服務項目", contact: "聯絡我們" },
  portfolio: { gallery: "看作品", items: "看接案項目", contact: "找我聊聊" },
};

// 拱門裡的店名：字多就縮小，再多就只放第一個字。
const archSize = (name) => {
  const length = [...name].length;
  return length > 10 ? "initial" : length > 6 ? "long" : "short";
};

// 第一個畫面的照片。有照片時取代原本的圖案（拱門招牌、圓盤），服務業的項目清單縮小疊在照片下緣。
const heroPhoto = (content, base, size) => photo(content.photos.hero, `${content.name}的照片`, { ...size, base, eager: true });

const panel = (content) =>
  content.items.list.length
    ? `<div class="panel"><p class="panel-title">服務項目</p><ul>${content.items.list
        .map((item) => `<li>${item.icon ? icon(item.icon) : ""}<span>${escape(item.name)}</span></li>`)
        .join("")}</ul></div>`
    : "";

const HERO_PHOTO = {
  food: (shot) => `<div class="hero-photo"><span class="sun" aria-hidden="true"></span>${shot}</div>`,
  service: (shot, content) => `<div class="hero-media">${shot}${panel(content)}</div>`,
  portfolio: (shot) => `<div class="hero-photo">${shot}</div>`,
};
const HERO_SIZE = { food: { width: 920, height: 1150 }, service: { width: 1200, height: 900 }, portfolio: { width: 960, height: 1200 } };

const ART = {
  // 餐飲：拱門招牌。
  food: (content) => {
    const size = archSize(content.name);
    return `<div class="emblem" aria-hidden="true"><span class="sun"></span><span class="arch name-${size}"><span class="arch-name">${
      size === "initial" ? first(content.name) : escape(content.name)
    }</span><span class="arch-initial">${first(content.name)}</span></span></div>`;
  },
  // 服務業：把服務項目直接列在第一個畫面。
  service: panel,
  portfolio: (content) => `<div class="disc" aria-hidden="true"><span>${first(content.name)}</span></div>`,
};

// 回傳 <body> 內的 HTML。content 必須先經過 normalize()。
// photoBase：預覽頁才給，格式固定是 /_z/preview/<64 個十六進位字元>/photo/；其他寫法一律當作沒給。
export function siteBody(content, home, { photoBase = "" } = {}) {
  return render(content, home, typeof photoBase === "string" && PREVIEW_BASE.test(photoBase) ? photoBase : PHOTO_BASE);
}

function render(content, home, base) {
  const labels = LABELS[content.template];
  const blocks = { features: features(content), items: items(content, base), gallery: gallery(content, base), story: story(content, base), contact: contact(content) };
  const order = Object.keys(labels).filter((id) => blocks[id]);
  const links = order.map((id) => [id, labels[id]]);
  // 個人作品有作品照片時，第一顆按鈕帶去作品。
  const targets = content.template === "portfolio" && blocks.gallery ? ["gallery", "contact"] : ["items", "contact"];
  const buttons = targets.filter((id) => blocks[id]).map((id) => [id, BUTTONS[content.template][id]]);
  const key = blocks.contact ? "contact" : (buttons[0]?.[0] ?? order[0]);
  const shot = heroPhoto(content, base, HERO_SIZE[content.template]);
  const art = shot ? HERO_PHOTO[content.template](shot, content) : ART[content.template](content);

  return `<div class="site t-${content.template} p-${content.palette}">
${header(content, links, key)}
<main>
${hero(content, art, buttons, shot)}
${order.map((id) => blocks[id]).join("\n")}
</main>
${footer(content, links, home)}
</div>`;
}
