import { head, section } from "./base.js";
import { e, icon, itemShot, tags, units } from "./parts.js";

// 品項（餐飲）／服務項目／接案項目 的幾種排法。約定見 src/site/base.js 開頭。
// 每一項：html(ctx) 回傳整個 <section>，css 全部寫在 .i-<名稱> 底下。
// 只有名稱的品項也要好看（不留空的框）；品項的照片只會是客戶自己上傳的。

const body = (item, photo = "") =>
  photo || item.note || item.text || item.tags.length
    ? `<div class="item-body">
${photo}
${item.note ? `<p class="note">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>`
    : "";
const list = (ctx, className, each) => `<ol class="${className} count-${ctx.content.items.list.length}">${ctx.content.items.list.map(each).join("")}</ol>`;
const top = (ctx) => head(ctx.content.items, "items", ctx.words.items);

export const VARIANTS = {
  // 一塊一塊直排的木牌，說明在木牌旁邊。
  plaques: {
    html: (ctx) =>
      section(
        ctx,
        "items",
        "i-plaques",
        `${top(ctx)}
${list(
  ctx,
  "menu",
  (item) => `<li>
<h3 class="plaque on-card${units(item.name) > 8 ? " small" : ""}">${e(item.name)}</h3>
${body(item, itemShot(ctx, item, { width: 800, height: 600 }))}
</li>`,
)}`,
      ),
    css: `
.i-plaques .menu{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3.5rem 2.5rem}
.i-plaques .menu.count-1{grid-template-columns:minmax(0,1fr)}
.i-plaques .menu.count-2,.i-plaques .menu.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.i-plaques .menu>li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:1.5rem;align-items:start}
.i-plaques .plaque{position:relative;writing-mode:vertical-rl;font-size:2.125rem;letter-spacing:.2em;line-height:1;padding:2.75rem .62em 1.5rem;border-radius:.125rem;box-shadow:0 1px 0 rgba(0,0,0,.18),0 .625rem 1.25rem -.75rem rgba(0,0,0,.35);white-space:nowrap;min-height:13rem}
.i-plaques .plaque::before{content:"";position:absolute;top:.8rem;left:50%;width:.5rem;height:.5rem;margin-left:-.25rem;border-radius:50%;background:var(--line);box-shadow:inset 0 1px 1px rgba(0,0,0,.35)}
.i-plaques .plaque.small{font-size:1.1875rem;letter-spacing:.1em;padding-inline:.9em}
.i-plaques .item-body{display:grid;gap:.625rem;padding-top:.75rem;border-top:1px solid var(--line)}
.i-plaques .photo{aspect-ratio:4/3}
.i-plaques .text{font-size:1.0625rem;line-height:2;color:var(--ink)}
@media (max-width:60rem){.i-plaques .menu{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:46rem){
.i-plaques .menu,.i-plaques .menu.count-2,.i-plaques .menu.count-4{grid-template-columns:minmax(0,1fr);gap:2.25rem}
.i-plaques .plaque{font-size:1.625rem;min-height:9rem;padding-top:2.25rem}
}`,
  },

  // 一張真的菜單：標題在左邊不動，右邊一列一項，名稱和備註之間是一排點。
  ledger: {
    html: (ctx) =>
      section(
        ctx,
        "items",
        "i-ledger",
        `${top(ctx)}
${list(ctx, "menu", (item) => {
  const photo = itemShot(ctx, item, { width: 480, height: 480 });
  return `<li>
<div class="menu-main">
<div class="menu-line"><h3>${e(item.name)}</h3>${item.note ? `<span class="dots" aria-hidden="true"></span><p class="note">${e(item.note)}</p>` : ""}</div>
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>
${photo}
</li>`;
})}`,
      ),
    css: `
.i-ledger .wrap{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:3rem 4rem;align-items:start}
.i-ledger .head{position:sticky;top:2rem;margin:0}
.i-ledger .menu{border-top:max(var(--bw),2px) solid var(--ink)}
.i-ledger .menu>li{display:flex;gap:1.5rem;align-items:flex-start;padding:1.625rem 0;border-bottom:1px solid var(--line)}
.i-ledger .menu-main{flex:1;min-width:0;display:grid;gap:.5rem}
.i-ledger .menu-line{display:flex;align-items:baseline;gap:1rem}
.i-ledger h3{font-size:1.625rem;line-height:1.3}
.i-ledger .dots{flex:1;min-width:1.5rem;border-bottom:2px dotted var(--muted);transform:translateY(-.35em);opacity:.6}
.i-ledger .note{flex:0 1 auto;max-width:55%;text-align:right}
.i-ledger .text{max-width:34em}
.i-ledger .photo{flex:none;width:7rem;aspect-ratio:1;border-radius:var(--r)}
@media (max-width:56rem){
.i-ledger .wrap{grid-template-columns:minmax(0,1fr);gap:var(--s3)}
.i-ledger .head{position:static}
}
@media (max-width:46rem){
.i-ledger .menu-line{flex-wrap:wrap;gap:.125rem 1rem}
.i-ledger h3{font-size:1.4375rem}
.i-ledger .note{max-width:100%;text-align:left}
.i-ledger .dots{display:none}
.i-ledger .photo{width:5.5rem}
}`,
  },

  // 大小不一的色塊，每一塊用不同的底。
  tiles: {
    html: (ctx) =>
      section(
        ctx,
        "items",
        "i-tiles",
        `${top(ctx)}
${list(ctx, "bento", (item, index) => {
  const photo = itemShot(ctx, item, { width: 800, height: 600 });
  return `<li class="sf-${["band", "inv", "accent", "bg"][index % 4]}">
${photo}
<h3>${e(item.name)}</h3>
${item.note ? `<p class="note">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</li>`;
})}`,
      ),
    css: `
.i-tiles .bento{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1.25rem}
.i-tiles .bento>li{grid-column:span 2;display:flex;flex-direction:column;align-items:flex-start;gap:.625rem;padding:2rem;border-radius:var(--r);border:var(--edge);min-height:13rem}
.i-tiles.sf-band .bento>li:nth-child(4n+1){background-color:var(--bg-card);color:var(--bg-on-card);--ink:var(--bg-on-card);--muted:var(--bg-card-muted);--mark:var(--bg-card-mark)}
.i-tiles.sf-inv .bento>li:nth-child(4n+2){background-color:var(--band-bg);color:var(--band-ink);--ink:var(--band-ink);--muted:var(--band-muted);--mark:var(--band-mark)}
.i-tiles.sf-bg .bento>li:nth-child(4n+4){background-color:var(--bg-card);color:var(--bg-on-card);--ink:var(--bg-on-card);--muted:var(--bg-card-muted);--mark:var(--bg-card-mark)}
.i-tiles .bento>li:nth-child(4n+2){border-bottom-left-radius:calc(var(--r) * 3)}
.i-tiles .bento>li:nth-child(4n+3){border-top-left-radius:calc(var(--r) * 3)}
.i-tiles .bento.count-2>li,.i-tiles .bento.count-4>li{grid-column:span 3}
.i-tiles .bento.count-5>li:nth-child(-n+2){grid-column:span 3}
.i-tiles h3{font-size:clamp(1.75rem,3.2vw,2.75rem);margin-top:auto;line-height:1.2}
.i-tiles .note{font-weight:var(--wb)}
.i-tiles .text{color:var(--ink)}
.i-tiles .tags li{color:var(--ink);border-color:currentColor;background:transparent}
.i-tiles .photo{order:-2;aspect-ratio:4/3;border-radius:calc(var(--r) * .6);margin-bottom:.5rem}
@media (max-width:60rem){.i-tiles .bento>li,.i-tiles .bento.count-5>li:nth-child(-n+2){grid-column:span 3}}
@media (max-width:46rem){
.i-tiles .bento>li,.i-tiles .bento.count-5>li:nth-child(-n+2),.i-tiles .bento.count-2>li,.i-tiles .bento.count-4>li{grid-column:span 6;min-height:0;padding:1.625rem 1.5rem}
.i-tiles h3{margin-top:0}
}`,
  },

  // 一列一項：名稱很大放左邊，說明在右邊，細線隔開。
  rows: {
    html: (ctx) =>
      section(
        ctx,
        "items",
        "i-rows",
        `${top(ctx)}
${list(ctx, "rows", (item) => {
  const photo = itemShot(ctx, item, { width: 720, height: 540 });
  return `<li${photo ? ' class="has-photo"' : ""}>
<h3>${e(item.name)}</h3>
${body(item)}
${photo}
</li>`;
})}`,
      ),
    css: `
.i-rows .rows{border-top:var(--bw) solid var(--ink)}
.i-rows .rows>li{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:1rem 3rem;align-items:start;padding:2.25rem 0;border-bottom:1px solid var(--line)}
.i-rows .rows>li.has-photo{grid-template-columns:minmax(0,5fr) minmax(0,4fr) minmax(0,3fr)}
.i-rows h3{font-size:clamp(1.625rem,3vw,2.25rem);line-height:1.35}
.i-rows .item-body{display:grid;gap:.5rem;padding-top:.375rem}
.i-rows .photo{aspect-ratio:4/3;border-radius:var(--r)}
@media (max-width:56rem){
.i-rows .rows>li,.i-rows .rows>li.has-photo{grid-template-columns:minmax(0,1fr);gap:.25rem;padding:1.75rem 0}
.i-rows .photo{max-width:24rem;margin-top:1rem}
}`,
  },

  // 一張表格：每一列前面是那個項目的小圖示（沒選圖示就是一個打勾的方格）。
  sheet: {
    icons: true,
    html: (ctx) =>
      section(
        ctx,
        "items",
        "i-sheet",
        `<div class="form on-card">
${head(ctx.content.items, "items", ctx.words.items, "head cell")}
${list(ctx, "rows", (item) => {
  const photo = itemShot(ctx, item, { width: 640, height: 480 });
  return `<li class="cell${photo ? " has-photo" : ""}">
<span class="mark" aria-hidden="true">${item.icon ? icon(item.icon) : `<span class="box"></span>`}</span>
<h3>${e(item.name)}</h3>
${body(item)}
${photo}
</li>`;
})}
</div>`,
      ),
    css: `
.i-sheet .form{border:var(--bw) solid var(--ink);border-radius:var(--r)}
.i-sheet .cell{padding:1.625rem 2rem;min-width:0}
.i-sheet .head{margin:0;padding-top:2rem;padding-bottom:2rem}
.i-sheet .rows>li{display:grid;grid-template-columns:3rem minmax(0,15rem) minmax(0,1fr);gap:1rem 2rem;align-items:start;border-top:var(--bw) solid var(--ink)}
.i-sheet .rows>li.has-photo{grid-template-columns:3rem minmax(0,15rem) minmax(0,1fr) 11rem}
.i-sheet .mark{width:2.5rem;height:2.5rem;color:var(--ink);display:grid;place-items:center}
.i-sheet .mark svg{stroke-width:3}
.i-sheet .box{position:relative;display:block;width:1.75rem;height:1.75rem;border:2px solid currentColor}
.i-sheet .box::after{content:"";position:absolute;left:.4375rem;top:.125rem;width:.5625rem;height:1rem;border:solid currentColor;border-width:0 3px 3px 0;transform:rotate(40deg)}
.i-sheet h3{font-size:1.5rem;line-height:1.35;padding-top:.125rem}
.i-sheet .item-body{display:grid;gap:.375rem;padding-top:.25rem}
.i-sheet .note{font-weight:var(--wb)}
.i-sheet .photo{aspect-ratio:4/3}
@media (max-width:60rem){
.i-sheet .rows>li,.i-sheet .rows>li.has-photo{grid-template-columns:3rem minmax(0,1fr)}
.i-sheet .item-body,.i-sheet .photo{grid-column:2}
.i-sheet .photo{max-width:20rem}
}
@media (max-width:46rem){
.i-sheet .cell{padding:1.375rem 1.25rem}
.i-sheet .rows>li,.i-sheet .rows>li.has-photo{grid-template-columns:2.25rem minmax(0,1fr);gap:.5rem 1rem}
.i-sheet .mark{width:2rem;height:2rem}
.i-sheet h3{font-size:1.3125rem}
}`,
  },

  // 目錄：名稱放得特別大，說明縮在右下角。
  bigtype: {
    html: (ctx) =>
      section(
        ctx,
        "items",
        "i-bigtype",
        `${top(ctx)}
${list(ctx, "list", (item) => {
  const photo = itemShot(ctx, item, { width: 800, height: 600 });
  return `<li${photo ? ' class="has-photo"' : ""}>
<h3 class="u-${Math.min(24, units(item.name))}">${e(item.name)}</h3>
${body(item)}
${photo}
</li>`;
})}`,
      ),
    css: `
.i-bigtype .list{border-top:max(var(--bw),2px) solid var(--ink)}
.i-bigtype .list>li{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:.75rem 3rem;align-items:end;padding:1.5rem 0 1.75rem;border-bottom:1px solid var(--ink)}
.i-bigtype .list>li.has-photo{grid-template-columns:minmax(0,6fr) minmax(0,4fr) minmax(0,2fr)}
.i-bigtype .list>li.has-photo h3{font-size:min(calc(5rem * var(--big)),calc((min(100vw,72rem) - 3rem) * .42 / var(--u) * var(--fit)))}
.i-bigtype h3{font-size:min(calc(5rem * var(--big)),calc((min(100vw,72rem) - 3rem) * .5 / var(--u) * var(--fit)));line-height:1.12;white-space:nowrap}
.i-bigtype .item-body{display:grid;gap:.375rem;padding-bottom:.5rem}
.i-bigtype .photo{aspect-ratio:4/3;border-radius:var(--r)}
@media (max-width:56rem){
.i-bigtype .list>li,.i-bigtype .list>li.has-photo{grid-template-columns:minmax(0,1fr);align-items:start}
.i-bigtype h3{font-size:min(3.75rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.i-bigtype .photo{max-width:22rem}
}`,
  },

  // 一張一張的說明卡片，有照片的卡片照片在上面。
  cards: {
    html: (ctx) =>
      section(
        ctx,
        "items",
        "i-cards",
        `${top(ctx)}
${list(ctx, "deck", (item) => {
  const photo = itemShot(ctx, item, { width: 800, height: 600 });
  return `<li class="card on-card">
${photo}
<div class="card-main">
<h3>${e(item.name)}</h3>
${item.note ? `<p class="note">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>
</li>`;
})}`,
      ),
    css: `
.i-cards .deck{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2rem;align-items:start}
.i-cards .deck.count-1{grid-template-columns:minmax(0,28rem)}
.i-cards .deck.count-2,.i-cards .deck.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.i-cards .deck>li{overflow:hidden;display:grid}
.i-cards .deck>li:nth-child(3n+2){margin-top:2rem}
.i-cards .deck.count-2>li:nth-child(n),.i-cards .deck.count-4>li:nth-child(n){margin-top:0}
.i-cards .deck.count-2>li:nth-child(2n),.i-cards .deck.count-4>li:nth-child(2n){margin-top:2rem}
.i-cards .card-main{display:grid;gap:.375rem;padding:1.375rem 1.5rem 1.5rem}
.i-cards h3{font-size:1.5rem;line-height:1.35;padding-bottom:.5rem;border-bottom:1px solid var(--line);margin-bottom:.25rem}
.i-cards .photo{aspect-ratio:4/3}
@media (max-width:60rem){.i-cards .deck{grid-template-columns:repeat(2,minmax(0,1fr))}.i-cards .deck>li:nth-child(n){margin-top:0}.i-cards .deck>li:nth-child(2n){margin-top:2rem}}
@media (max-width:46rem){.i-cards .deck,.i-cards .deck.count-2,.i-cards .deck.count-4{grid-template-columns:minmax(0,1fr);gap:1.25rem}.i-cards .deck>li:nth-child(n),.i-cards .deck.count-2>li:nth-child(n),.i-cards .deck.count-4>li:nth-child(n){margin-top:0}}`,
  },
};
