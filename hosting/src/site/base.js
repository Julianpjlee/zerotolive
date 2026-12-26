import { credit, e, eyebrow, first, nav } from "./parts.js";

// 每個選項（src/site/hero.js、items.js……）都照同一份約定寫，任何合規的組合才接得起來：
//
// - 顏色只用這一組變數（值跟著所在的「底」換，見 src/palettes.js）：
//   --bg --ink --muted --line --mark --btn --on-btn --card --on-card --card-muted --card-mark --card-line。
//   浮在底上的卡片加 class "on-card"，裡面照樣用 --ink、--muted、--mark。不可以寫死顏色。
// - 形狀只用細節（detail）給的變數：--r 圓角、--r-btn 按鈕圓角、--bw 框線粗細、--edge 框線（含顏色）、
//   --rule 區塊之間的線、--shadow 卡片的陰影。
// - 字體只用 --disp（標題）、--body（內文）、--wd（標題粗細）、--wb（內文裡的粗體）。
// - 間距用 --s1…--s5，區塊上下的留白是 --sec。
// - 區塊一律用 section()：<section class="sec <區塊> <軸的字首>-<選項> sf-<底>">，樣式都寫在 .<字首>-<選項> 底下，
//   不會漏到別的區塊。標題用 head()。照片、連結、客戶的字一律用 parts.js 的零件。
// - 共用的元素（.eyebrow、.lead、.note、.button、.tags、.info、.prose、.quote、.card）在這裡定好了，選項只管排版。

export const section = (ctx, id, variant, inner, extra = "") =>
  `<section class="sec ${id} ${variant} sf-${ctx.surfaces[id] ?? "bg"}${extra}" aria-labelledby="${id}">
<div class="wrap">
${inner}
</div>
</section>`;

// 區塊的標題（小標、標題、說明）。fallback：沒寫標題時用這個版型對那一區的叫法。
export const head = (block, id, fallback = "", className = "head") => {
  const title = block.title || fallback;
  return `<div class="${className}">
${eyebrow(block.eyebrow, title)}
<h2 id="${id}">${e(title)}</h2>
${block.lead ? `<p class="lead">${e(block.lead)}</p>` : ""}
</div>`;
};

// 頁首。over：疊在第一個畫面上面（滿版照片）。surface：跟著第一個畫面的底。brand：左上角寫什麼（預設是名稱）。
export const header = (ctx, { over = false, surface = "bg", brand = "" } = {}) => `<header class="top${over ? " over" : ""} sf-${surface}">
<div class="wrap">
<a class="brand" href="#top"><span class="glyph" aria-hidden="true">${first(ctx.content.name)}</span><span>${e(brand || ctx.content.name)}</span></a>
${nav(ctx)}
</div>
</header>`;

export const footer = (ctx) => `<footer class="bottom sf-bg">
<div class="wrap">
<p class="foot-brand">${e(ctx.content.name)}</p>
${nav(ctx, "頁尾選單", false)}
${credit(ctx)}
</div>
</footer>`;

// 共用的底：歸零、間距、共用的元素、「示意圖」標籤、預覽的橫條。
// 基本的歸零樣式用 :where(.site)，權重是 0，後面單一 class 的 margin、padding 才蓋得過去。
export const BASE = `
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0}
.site{--sys:system-ui,-apple-system,"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif;--s1:.5rem;--s2:1rem;--s3:1.5rem;--s4:2.5rem;--s5:4rem;--sec:clamp(3.75rem,8vw,6rem);--ring:var(--mark);font-family:var(--body);line-height:1.85;font-size:1rem;-webkit-font-smoothing:antialiased;overflow-x:clip;display:flex;flex-direction:column;min-height:100vh}
.site main{flex:1 0 auto}
:where(.site) :is(h1,h2,h3,p,ol,ul,dl,dd,dt,figure){margin:0;padding:0}
:where(.site) :is(ol,ul){list-style:none}
:where(.site) a{color:inherit}
:where(.site) p{text-wrap:pretty}
:where(.site) :is(h1,h2,h3,p,li,dd,dt,a,span){overflow-wrap:anywhere}
:where(.site) :is(h1,h2,h3){line-height:1.3;text-wrap:balance;font-family:var(--disp);font-weight:var(--wd);letter-spacing:var(--ls)}
:where(.site) h1 span,:where(.site) .quote span{display:block}
:where(.site) section{scroll-margin-top:1.5rem}
.site a:focus-visible{outline:3px solid var(--ring,currentColor);outline-offset:3px}
.wrap{width:100%;max-width:72rem;margin:0 auto;padding:0 1.5rem}
.icon{display:block;width:100%;height:100%}
.photo{position:relative;display:block;width:100%;overflow:hidden;isolation:isolate}
.photo img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;object-position:50% 40%;font-size:.75rem}
.stock-tag{position:absolute;right:.625rem;bottom:.625rem;z-index:3;padding:.125rem .5625rem;border-radius:999px;background:rgba(18,18,18,.66);border:1px solid rgba(255,255,255,.55);color:#fff;font-family:var(--sys);font-size:.75rem;font-weight:600;line-height:1.6;letter-spacing:.12em;white-space:nowrap;writing-mode:horizontal-tb}
${Array.from({ length: 24 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.sec{padding:var(--sec) 0}
.sec.sf-bg+.sec.sf-bg,.sec.sf-band+.sec.sf-band,.sec.sf-inv+.sec.sf-inv{border-top:var(--rule)}
.head{display:grid;gap:.5rem;margin-bottom:var(--s4);justify-items:start}
.head h2{font-size:clamp(1.75rem,3.6vw,2.75rem)}
.eyebrow{font-size:.8125rem;letter-spacing:.24em;color:var(--mark);font-weight:var(--wb)}
.lead{color:var(--muted);max-width:34em}
.note{color:var(--mark);font-size:.875rem;letter-spacing:.08em}
.text{color:var(--muted)}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;align-items:center}
.button{display:inline-flex;align-items:center;justify-content:center;min-height:3rem;padding:0 1.5rem;background:var(--btn);color:var(--on-btn);border:var(--bw) solid var(--btn);border-radius:var(--r-btn);text-decoration:none;font-weight:var(--wb);letter-spacing:.06em}
.button.ghost{background:transparent;color:var(--ink);border-color:currentColor}
.button:hover{filter:brightness(1.08)}
.tags{display:flex;flex-wrap:wrap;gap:.375rem}
.tags li{font-size:.8125rem;letter-spacing:.08em;line-height:1.7;padding:0 .625rem;border:1px solid var(--mark);color:var(--mark);border-radius:var(--r-btn)}
.info{border-top:var(--bw) solid var(--ink)}
.info div{display:grid;grid-template-columns:7.5rem minmax(0,1fr);gap:1rem;padding:1rem 0;border-bottom:1px solid var(--line)}
.info dt{color:var(--muted);font-size:.875rem;letter-spacing:.14em;padding-top:.2em}
.info dd{font-size:1.125rem}
.info a{text-underline-offset:.3em;text-decoration-thickness:1px}
.prose{display:grid;gap:1.1em;max-width:34em;font-size:1.0625rem;line-height:2}
.quote{font-family:var(--disp);font-weight:var(--wd);letter-spacing:var(--ls);font-size:clamp(1.75rem,4vw,3rem);line-height:1.35}
.card{background:var(--card);border:var(--card-edge);border-radius:var(--r);box-shadow:var(--shadow)}
.credit{font-size:.8125rem;color:var(--muted)}
.t-portfolio .gallery .photo{background:var(--card)}
.t-portfolio .gallery .photo img{object-fit:contain}

.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.5rem;min-height:4.5rem}
.top.over{position:absolute;inset:0 0 auto;z-index:5;background:transparent}
.brand{display:inline-flex;align-items:center;gap:.625rem;font-family:var(--disp);font-weight:var(--wd);font-size:1.1875rem;letter-spacing:.08em;line-height:1.35;text-decoration:none;min-width:0}
.glyph{display:none}
.top nav{flex:none;display:flex;gap:1.75rem;font-size:.9375rem;letter-spacing:.08em}
.top nav a{text-decoration:none;padding:.5rem 0;white-space:nowrap;color:var(--muted)}
.top nav a:hover{color:var(--ink)}
.top nav a.key{color:var(--ink);font-weight:var(--wb);border-bottom:var(--bw) solid var(--mark)}
.top.over nav a{color:var(--ink)}

.bottom{padding:2.5rem 0 3rem;border-top:var(--rule)}
.bottom .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 2rem}
.foot-brand{font-family:var(--disp);font-weight:var(--wd);font-size:1.125rem;letter-spacing:.1em;min-width:0}
.bottom nav{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;font-size:.875rem}
.bottom nav a{text-decoration:none;color:var(--muted);display:inline-flex;align-items:center;min-height:2.75rem}
.bottom .credit{flex-basis:100%}
@media (max-width:46rem){
.wrap{padding:0 1.25rem}
.top .wrap{min-height:4rem}
.top nav a:not(.key){display:none}
.info div{grid-template-columns:6rem minmax(0,1fr)}
.head{margin-bottom:var(--s3)}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.site *{transition:none!important;animation:none!important}}
.preview-bar{position:sticky;bottom:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1.25rem;padding:.75rem 1.25rem;background:#fef3c7;color:#451a03;border-top:2px solid #b45309;font-family:system-ui,-apple-system,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;font-size:.9375rem;line-height:1.5}
.preview-bar p{margin:0}
.preview-bar strong{display:inline-block;margin-right:.75rem;font-size:1.0625rem}
.preview-bar a{flex:none;display:inline-flex;align-items:center;min-height:2.75rem;padding:.5rem 1.125rem;border-radius:999px;background:#451a03;color:#fff;font-weight:700;text-decoration:none}
.preview-bar a:focus-visible{outline:3px solid #b45309;outline-offset:2px}
`;

// 字體的搭配：只設定變數。
const SERIF_FALLBACK = `"Songti TC","PMingLiU",serif`;
export const TYPE_CSS = {
  mincho: `.site{--fit:.9;--disp:"Cactus Classical Serif","Noto Serif TC",${SERIF_FALLBACK};--body:"Noto Serif TC",${SERIF_FALLBACK};--wd:400;--wb:700;--ls:.08em;--big:1}`,
  song: `.site{--fit:.95;--disp:"Noto Serif TC",${SERIF_FALLBACK};--body:var(--sys);--wd:900;--wb:700;--ls:.02em;--big:1}`,
  round: `.site{--fit:.95;--disp:"Chiron GoRound TC",var(--sys);--body:"Chiron GoRound TC",var(--sys);--wd:900;--wb:900;--ls:.02em;--big:1;font-weight:500}`,
  gothic: `.site{--fit:.96;--disp:"Noto Sans TC",var(--sys);--body:"Noto Sans TC",var(--sys);--wd:900;--wb:700;--ls:0em;--big:1}`,
  thin: `.site{--fit:.88;--disp:"Chocolate Classical Sans",var(--sys);--body:"Chocolate Classical Sans",var(--sys);--wd:400;--wb:400;--ls:.1em;--big:.92;letter-spacing:.03em}`,
  kai: `.site{--fit:.91;--disp:"LXGW WenKai TC","BiauKai","DFKai-SB",serif;--body:"LXGW WenKai TC","BiauKai","DFKai-SB",serif;--wd:700;--wb:700;--ls:.06em;--big:1;font-size:1.0625rem}`,
  edit: `.site{--fit:.93;--disp:"Noto Serif TC",${SERIF_FALLBACK};--body:"Noto Sans TC",var(--sys);--wd:700;--wb:700;--ls:.04em;--big:.96}`,
  brush: `.site{--fit:.88;--disp:"Cactus Classical Serif","Noto Serif TC",${SERIF_FALLBACK};--body:"Noto Sans TC",var(--sys);--wd:400;--wb:700;--ls:.1em;--big:1}`,
};

// 細節：線、框、圓角、陰影、按鈕、小標、頁首的樣子。
export const DETAIL_CSS = {
  hair: `.site{--r:0px;--r-btn:0px;--bw:1px;--edge:1px solid var(--line);--card-edge:1px solid var(--card-line);--rule:1px solid var(--line);--shadow:none}
.eyebrow::before{content:"";display:inline-block;width:2rem;height:1px;background:currentColor;vertical-align:middle;margin-right:.75rem}
.button{min-height:3.125rem;letter-spacing:.14em}
.button.ghost{border-color:transparent;border-bottom-color:currentColor;padding:0 .25rem}
.top .wrap{border-bottom:1px solid var(--line)}
.top.over .wrap{border-bottom-color:transparent}`,
  block: `.site{--r:0px;--r-btn:0px;--bw:2.5px;--edge:2.5px solid var(--ink);--card-edge:2.5px solid var(--on-card);--rule:2.5px solid var(--ink);--shadow:.375rem .375rem 0 var(--ink)}
.eyebrow{display:inline-block;background:var(--ink);color:var(--bg);padding:.0625rem .625rem;letter-spacing:.2em;font-size:.75rem}
.button{border-color:var(--ink);box-shadow:.25rem .25rem 0 var(--ink)}
.button.ghost{background:var(--bg)}
.tags li{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.top{padding-top:1rem}
.top .wrap{min-height:0;padding-top:0;padding-bottom:0}
.top .wrap{border:var(--edge);max-width:calc(72rem - 3rem);width:calc(100% - 3rem);padding:0;align-items:stretch;gap:0;background:var(--bg)}
.brand{padding:.75rem 1.25rem}
.top nav{gap:0}
.top nav a{display:flex;align-items:center;padding:.75rem 1.125rem;border-left:var(--edge);color:var(--ink);font-weight:var(--wb)}
.top nav a.key{background:var(--btn);color:var(--on-btn);border-bottom:0}
.top.over .wrap{color:var(--ink)}
@media (max-width:46rem){.top .wrap{width:calc(100% - 2.5rem)}}`,
  soft: `.site{--r:1.5rem;--r-btn:999px;--bw:0px;--edge:0px solid transparent;--card-edge:0px solid transparent;--rule:0px solid transparent;--shadow:none}
.eyebrow{display:inline-block;border:1.5px solid var(--mark);color:var(--ink);padding:.125rem .875rem;border-radius:999px;letter-spacing:.14em}
.button{border-width:1.5px;min-height:3.25rem;padding:0 1.75rem}
.info{border-top:0}
.top nav a.key{background:var(--btn);color:var(--on-btn);padding:.5rem 1.125rem;border-radius:999px;border-bottom:0}
.sec.sf-bg+.sec.sf-bg,.sec.sf-band+.sec.sf-band,.sec.sf-inv+.sec.sf-inv{padding-top:0}`,
  seal: `.site{--r:.1875rem;--r-btn:.125rem;--bw:1px;--edge:1px solid var(--line);--card-edge:1px solid var(--card-line);--rule:3px double var(--line);--shadow:0 .75rem 1.5rem -1rem rgba(0,0,0,.4)}
.eyebrow{letter-spacing:.42em}
.head h2{padding-left:1rem;border-left:.25rem solid var(--mark)}
.button{letter-spacing:.2em;min-height:3.125rem}
.glyph{display:grid;place-items:center;flex:none;width:1.75em;height:1.75em;background:var(--btn);color:var(--on-btn);border-radius:.1875rem;font-size:1rem;line-height:1;letter-spacing:0}
.top .wrap{border-bottom:3px double var(--line)}
.top.over .wrap{border-bottom-color:transparent}`,
  tape: `.site{--r:.5rem;--r-btn:.5rem;--bw:1.5px;--edge:1.5px dashed var(--ink);--card-edge:1.5px dashed var(--on-card);--rule:1.5px dashed var(--line);--shadow:none}
.eyebrow{display:inline-block;background:linear-gradient(transparent 45%,color-mix(in srgb,var(--mark) 28%,transparent) 45%);padding:0 .375rem;letter-spacing:.16em;color:var(--ink);transform:rotate(-1.5deg)}
.head h2{text-decoration:underline wavy var(--mark);text-decoration-thickness:2px;text-underline-offset:.3em;padding-bottom:.35em}
.button{border-style:solid;box-shadow:.1875rem .1875rem 0 var(--mark)}
.tags li{border-style:dashed}
.info{border-top-style:dashed}
.info div{border-bottom-style:dashed}
.top nav a.key{border-bottom-style:dashed}`,
  sticker: `.site{--r:1.25rem;--r-btn:999px;--bw:2.5px;--edge:2.5px solid var(--ink);--card-edge:2.5px solid var(--on-card);--rule:0px solid transparent;--shadow:.3125rem .375rem 0 var(--ink)}
.eyebrow{display:inline-block;background:var(--btn);color:var(--on-btn);border:2px solid var(--ink);padding:0 .75rem;border-radius:.375rem;letter-spacing:.12em;transform:rotate(-2deg)}
.button{border-color:var(--ink);box-shadow:.1875rem .25rem 0 var(--ink)}
.button.ghost{background:var(--bg)}
.tags li{border:2px solid var(--ink);color:var(--ink);background:var(--bg)}
.info{border-top:0}
.top{padding-top:1rem}
.top .wrap{min-height:3.5rem;width:calc(100% - 3rem);max-width:calc(72rem - 3rem);padding:.25rem .5rem .25rem 1.5rem;border:var(--edge);border-radius:999px;background:var(--bg-bg);color:var(--bg-ink);box-shadow:var(--shadow)}
.top .wrap{--ink:var(--bg-ink);--muted:var(--bg-muted);--btn:var(--bg-ink);--on-btn:var(--bg-bg)}
.top nav{gap:1.25rem}
.top nav a.key{background:var(--btn);color:var(--on-btn);padding:.375rem 1.125rem;border-radius:999px;border-bottom:0}
.top.over nav a:not(.key){color:var(--muted)}
.sec.sf-bg+.sec.sf-bg,.sec.sf-band+.sec.sf-band,.sec.sf-inv+.sec.sf-inv{padding-top:0}
@media (max-width:46rem){.top .wrap{width:calc(100% - 2.5rem);padding-left:1.25rem}}`,
};

// 照片的處理：只作用在封面與故事的照片（class "fx"）；"tone" 只跟著染色（滿版的封面）。
export const PHOTO_CSS = {
  plain: `.fx{border-radius:var(--r)}`,
  duo: `.fx{border-radius:var(--r)}
:is(.fx,.tone) img{filter:grayscale(1) contrast(1.12) brightness(1.02)}
:is(.fx,.tone)::before{content:"";position:absolute;inset:0;z-index:1;background:var(--accent-bg);mix-blend-mode:multiply;pointer-events:none}`,
  frame: `.fx:not(.flush){border:.75rem solid var(--bg-card);outline:1px solid var(--line);box-shadow:0 1.5rem 2.5rem -1.5rem rgba(0,0,0,.55)}
@media (max-width:46rem){.fx:not(.flush){border-width:.5rem}}`,
  tilt: `.fx{border-radius:var(--r)}
.fx:not(.flush){border:var(--bw) solid var(--ink);transform:rotate(-2.5deg);box-shadow:var(--shadow)}
.story .fx:not(.flush){transform:rotate(2deg)}`,
  arch: `.fx{border-radius:14rem 14rem var(--r) var(--r)}`,
  cut: `.fx{clip-path:polygon(0 0,calc(100% - 3.5rem) 0,100% 3.5rem,100% 100%,0 100%)}`,
};
