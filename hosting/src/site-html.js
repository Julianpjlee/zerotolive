import { escape } from "./html.js";
import { icon } from "./icons.js";

// 客戶網站的版面全部固定在這個檔案與 site-css.js，客戶與 AI 只能提供文字、從清單選圖示。
// 圖案都是自己畫的 SVG 與 CSS，不用外部圖片。三種版型的區塊順序與長相刻意不同。

const first = (value) => escape([...value][0] ?? "");
const paragraphs = (value) =>
  value
    .split(/\n{2,}/)
    .map((part) => `<p>${escape(part)}</p>`)
    .join("");

const heading = ({ eyebrow, title, lead }, id) => `<div class="heading">
${eyebrow ? `<p class="eyebrow">${escape(eyebrow)}</p>` : ""}
<h2 id="${id}">${escape(title)}</h2>
${lead ? `<p class="lead">${escape(lead)}</p>` : ""}
</div>`;

const tags = (list) => (list.length ? `<ul class="tags">${list.map((tag) => `<li>${escape(tag)}</li>`).join("")}</ul>` : "");

// 電話可以直接點了撥號；其他聯絡方式只顯示文字，不做成連結（避免被拿來放釣魚網址）。
function value(row) {
  const digits = row.value.replace(/[\s()-]/g, "");
  return /^\+?\d{8,13}$/.test(digits) ? `<a href="tel:${digits}">${escape(row.value)}</a>` : escape(row.value);
}

const info = (content) =>
  `<dl class="info">${content.info.map((row) => `<div><dt>${escape(row.label)}</dt><dd>${value(row)}</dd></div>`).join("")}</dl>`;

function header(content, links) {
  return `<header class="top">
<div class="wrap">
<a class="brand" href="#top"><span class="mark" aria-hidden="true">${first(content.name)}</span>${escape(content.name)}</a>
<nav aria-label="主要選單">${links.map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}</nav>
</div>
</header>`;
}

function hero(content, art, links) {
  const { eyebrow, headline, lead } = content.hero;
  const [primary, secondary] = links;
  return `<section class="hero" id="top">
<div class="wrap">
<div class="hero-text">
${eyebrow ? `<p class="eyebrow">${escape(eyebrow)}</p>` : ""}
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
  return `<section class="features" aria-labelledby="features">
<div class="wrap">
${heading(content.features, "features")}
<ol class="feature-list count-${list.length}">${list
    .map(
      (item, index) => `<li>
<span class="number" aria-hidden="true">0${index + 1}</span>
<div><h3>${escape(item.title)}</h3>
<p>${escape(item.text)}</p></div>
</li>`,
    )
    .join("")}</ol>
</div>
</section>`;
}

const itemText = (item) => `<h3>${escape(item.name)}</h3>
${item.note ? `<p class="note">${escape(item.note)}</p>` : ""}
${item.text ? `<p class="text">${escape(item.text)}</p>` : ""}
${tags(item.tags)}`;

const ITEM = {
  // 餐飲：上方是色塊與圖示的卡片；沒有合適的圖示就只留文字。
  food: (item) => `<li class="card">
${item.icon ? `<div class="tile" aria-hidden="true">${icon(item.icon)}</div>` : ""}
<div class="card-body">${itemText(item)}</div>
</li>`,
  // 服務業、個人作品：一列一項。
  service: (item, index) => `<li class="row">
<span class="badge" aria-hidden="true">${item.icon ? icon(item.icon) : `0${index + 1}`}</span>
<div class="row-body">${itemText(item)}</div>
</li>`,
  portfolio: (item, index) => `<li class="row">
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
  const { eyebrow, title, quote, text } = content.story;
  if (!text) return "";
  // 個人作品不放金句框，改成一段大字。
  const showQuote = quote.length > 0 && content.template !== "portfolio";
  return `<section class="story${showQuote ? "" : " plain"}" aria-labelledby="story">
<div class="wrap">
${showQuote ? `<div class="quote"><p>${quote.map((line) => `<span>${escape(line)}</span>`).join("")}</p></div>` : ""}
<div class="story-text">
${eyebrow ? `<p class="eyebrow">${escape(eyebrow)}</p>` : ""}
<h2 id="story">${escape(title)}</h2>
${paragraphs(text)}
</div>
</div>
</section>`;
}

// 只有客戶給了資料才有這一區；沒有資料時不放「歡迎聯絡」這種落空的邀請。
function contact(content) {
  if (!content.info.length) return "";
  const { title, text } = content.contact;
  return `<section class="contact" aria-labelledby="contact">
<div class="wrap">
<div class="contact-box">
<div>
<h2 id="contact">${escape(title || "聯絡資訊")}</h2>
${text ? `<p>${escape(text)}</p>` : ""}
</div>
${info(content)}
</div>
</div>
</section>`;
}

function footer(content, links, home) {
  return `<footer class="bottom">
<div class="wrap">
<div class="bottom-grid">
<div>
<p class="brand"><span class="mark" aria-hidden="true">${first(content.name)}</span>${escape(content.name)}</p>
${content.tagline ? `<p class="tagline">${escape(content.tagline)}</p>` : ""}
</div>
<nav aria-label="頁尾選單">${links.map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}</nav>
${content.info.length ? info(content) : ""}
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

const ART = {
  // 餐飲：拱門招牌。
  food: (content) =>
    `<div class="emblem" aria-hidden="true"><span class="sun"></span><span class="arch"><span>${escape(content.name)}</span></span></div>`,
  // 服務業：把服務項目直接列在第一個畫面。
  service: (content) =>
    content.items.list.length
      ? `<div class="panel"><p class="panel-title">${escape(content.items.title || "服務項目")}</p><ul>${content.items.list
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
  const heroLinks = [links.find(([id]) => id === "items"), links.find(([id]) => id === "contact")].filter(Boolean);

  return `<div class="site t-${content.template} p-${content.palette}">
${header(content, links)}
<main>
${hero(content, ART[content.template](content), heroLinks)}
${order.map((id) => blocks[id]).join("\n")}
</main>
${footer(content, links, home)}
</div>`;
}
