import { escape } from "./html.js";
import { icon } from "./icons.js";

// 客戶網站的版面全部固定在這個檔案與 site-css.js，客戶與 AI 只能提供文字、從清單選圖示。
// 圖案都是自己畫的 SVG 與 CSS，不用外部圖片。三種版型的區塊順序與長相刻意不同。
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

function link(value) {
  const digits = value.replace(/[\s()-]/g, "");
  if (PHONE.test(digits)) return { label: "電話", text: value, href: `tel:${digits}`, action: "撥打電話" };
  if (EMAIL.test(value) && !value.includes("..")) return { label: "Email", text: value, href: `mailto:${value}`, action: "寄 Email" };
  const instagram = INSTAGRAM.exec(value)?.[1];
  if (instagram && !/^\.|\.$|\.\./.test(instagram) && !INSTAGRAM_RESERVED.has(instagram.toLowerCase())) {
    return { label: "IG", text: `@${instagram}`, href: `https://www.instagram.com/${instagram}/`, action: "到 IG 看看", external: true };
  }
  const line = LINE.exec(value)?.[1];
  if (line && !/^@?id$/i.test(line) && /[A-Za-z0-9]/.test(line)) {
    // 前面有 @ 的是官方帳號，網址寫法和個人帳號不同。
    const href = line.startsWith("@") ? `https://line.me/R/ti/p/${line}` : `https://line.me/ti/p/~${line}`;
    return { label: "LINE", text: line, href, action: "加 LINE", external: true };
  }
  return null;
}

const anchor = (match, text, className = "") =>
  `<a${className ? ` class="${className}"` : ""} href="${escape(match.href)}"${match.external ? ' rel="noopener noreferrer"' : ""}>${text}</a>`;

const contactLink = (row) => (row.label === "聯絡方式" ? link(row.value) : null);

function info(content) {
  return `<dl class="info">${content.info
    .map((row) => {
      // 只有客戶填的「聯絡方式」那一列會做成連結；營業時間、地址寫成數字也不會被當成電話。
      const match = contactLink(row);
      const label = match ? match.label : row.label;
      return `<div><dt>${escape(label)}</dt><dd>${match ? anchor(match, escape(match.text)) : escape(row.value)}</dd></div>`;
    })
    .join("")}</dl>`;
}

function header(content, links) {
  return `<header class="top">
<div class="wrap">
<a class="brand" href="#top"><span class="mark" aria-hidden="true">${first(content.name)}</span><span class="brand-name">${escape(content.name)}</span></a>
<nav aria-label="主要選單">${links.map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}</nav>
</div>
</header>`;
}

function hero(content, art, buttons) {
  const { headline, lead } = content.hero;
  const [primary, secondary] = buttons;
  return `<section class="hero${art ? "" : " solo"}" id="top">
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

const ITEM = {
  // 餐飲：拱形色塊加圖示；沒有合適的圖示就放名稱的第一個字。
  food: (item) => `<li class="card">
<div class="tile" aria-hidden="true">${item.icon ? icon(item.icon) : `<span class="initial">${first(item.name)}</span>`}</div>
<div class="card-body">${itemText(item)}</div>
</li>`,
  // 服務業：一格一項，上面是圖示。
  service: (item, index) => `<li class="row">
<span class="badge" aria-hidden="true">${item.icon ? icon(item.icon) : `0${index + 1}`}</span>
<div class="row-body">${itemText(item)}</div>
</li>`,
  // 個人作品：大數字加一小塊圖樣。
  portfolio: (item, index) => `<li class="row">
<span class="number" aria-hidden="true">0${index + 1}</span>
<span class="badge pattern-${(index % 3) + 1}" aria-hidden="true">${item.icon ? icon(item.icon) : ""}</span>
<div class="row-body">${itemText(item)}</div>
</li>`,
};

function items(content) {
  const { list } = content.items;
  if (!list.length) return "";
  return `<section class="items" aria-labelledby="items">
<div class="wrap">
${heading(content.items, "items")}
<ol class="item-list count-${list.length}">${list.map(ITEM[content.template]).join("")}</ol>
</div>
</section>`;
}

function story(content) {
  const { title, quote, text } = content.story;
  if (!text) return "";
  // 個人作品不放金句，改成一段大字。
  const showQuote = quote.length > 0 && content.template !== "portfolio";
  return `<section class="story${showQuote ? "" : " plain"}" aria-labelledby="story">
<div class="wrap">
${showQuote ? `<div class="quote"><p>${quote.map((line) => `<span>${escape(line)}</span>`).join("")}</p></div>` : ""}
<div class="story-text">
${eyebrow(content.story.eyebrow, title)}
<h2 id="story">${escape(title)}</h2>
<div class="prose">${paragraphs(text)}</div>
</div>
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

const LABELS = {
  food: { features: "特色", items: "品項", story: "故事", contact: "來店資訊" },
  service: { items: "服務項目", features: "特色", story: "關於我們", contact: "聯絡" },
  portfolio: { items: "接案項目", story: "關於我", features: "合作方式", contact: "聯絡" },
};

// 第一個畫面的兩顆按鈕：帶去品項與聯絡區塊。
const BUTTONS = {
  food: { items: "看看賣什麼", contact: "怎麼找到我們" },
  service: { items: "看服務項目", contact: "聯絡我們" },
  portfolio: { items: "看接案項目", contact: "找我聊聊" },
};

// 拱門裡的店名：字多就縮小，再多就只放第一個字。
const archSize = (name) => {
  const length = [...name].length;
  return length > 10 ? "initial" : length > 6 ? "long" : "short";
};

const ART = {
  // 餐飲：拱門招牌。
  food: (content) => {
    const size = archSize(content.name);
    return `<div class="emblem" aria-hidden="true"><span class="sun"></span><span class="arch name-${size}"><span class="arch-name">${
      size === "initial" ? first(content.name) : escape(content.name)
    }</span><span class="arch-initial">${first(content.name)}</span></span></div>`;
  },
  // 服務業：把服務項目直接列在第一個畫面。
  service: (content) =>
    content.items.list.length
      ? `<div class="panel"><p class="panel-title">服務項目</p><ul>${content.items.list
          .map((item) => `<li>${item.icon ? icon(item.icon) : ""}<span>${escape(item.name)}</span></li>`)
          .join("")}</ul></div>`
      : "",
  portfolio: (content) => `<div class="disc" aria-hidden="true"><span>${first(content.name)}</span></div>`,
};

// 回傳 <body> 內的 HTML。content 必須先經過 normalize()。
export function siteBody(content, home) {
  const labels = LABELS[content.template];
  const blocks = { features: features(content), items: items(content), story: story(content), contact: contact(content) };
  const order = Object.keys(labels).filter((id) => blocks[id]);
  const links = order.map((id) => [id, labels[id]]);
  const buttons = ["items", "contact"].filter((id) => blocks[id]).map((id) => [id, BUTTONS[content.template][id]]);

  return `<div class="site t-${content.template} p-${content.palette}">
${header(content, links)}
<main>
${hero(content, ART[content.template](content), buttons)}
${order.map((id) => blocks[id]).join("\n")}
</main>
${footer(content, links, home)}
</div>`;
}
