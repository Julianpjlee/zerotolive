import { action, credit, e, eyebrow, galleryShots, heroShot, icon, info, itemShot, jumps, nav, paragraphs, spans, storyShot, tags, widest } from "./parts.js";

// 工單（服務業）：整頁像一張填好的工作單。每一區都是格線框起來的格子，粗黑的字，
// 服務項目在第一個畫面就是一排打了勾的方格。大膽的地方是「整頁都是表格」；顏色只有黑、底色和一個警示色。
export const ORDER = ["items", "features", "gallery", "story", "contact"];

const label = (text) => `<p class="label">${text}</p>`;

export function render(ctx) {
  const { content, has, links } = ctx;
  const { hero, features, items, story } = content;
  const shot = heroShot(ctx, { width: 1600, height: 640 });
  const shots = galleryShots(ctx, { width: 900, height: 675 });
  const storyPhoto = storyShot(ctx, { width: 800, height: 1000 });
  const name = (id) => links.find(([key]) => key === id)?.[1] ?? "";
  const jump = jumps(ctx);

  return {
    header: `<header class="top">
<div class="wrap">
<div class="sheet bar">
<a class="brand cell" href="#top">${e(content.name)}</a>
${nav(ctx)}
</div>
</div>
</header>`,

    hero: `<section class="hero" id="top">
<div class="wrap">
<div class="sheet hero-sheet${has.items ? " has-list" : ""}${shot ? " has-photo" : ""}">
<div class="cell title">
${eyebrow(hero.eyebrow)}
<h1 class="u-${widest(hero.headline)}">${spans(hero.headline)}</h1>
${hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : ""}
${jump ? `<p class="buttons">${jump}</p>` : ""}
</div>
${
  has.items
    ? `<div class="cell checks">
${label(name("items"))}
<ul>${items.list.map((item) => `<li><span class="box" aria-hidden="true"></span>${e(item.name)}</li>`).join("")}</ul>
</div>`
    : ""
}
${shot ? `<div class="cell shot">${shot}</div>` : ""}
</div>
</div>
</section>`,

    items: has.items
      ? `<section class="items" aria-labelledby="items">
<div class="wrap">
<div class="sheet">
<div class="cell head">
${label(name("items"))}
${eyebrow(items.eyebrow, items.title)}
<h2 id="items">${e(items.title || name("items"))}</h2>
${items.lead ? `<p class="lead">${e(items.lead)}</p>` : ""}
</div>
<ol class="rows">${items.list
          .map((item) => {
            const photo = itemShot(ctx, item, { width: 640, height: 480 });
            return `<li class="cell${photo ? " has-photo" : ""}">
<span class="glyph" aria-hidden="true">${item.icon ? icon(item.icon) : `<span class="box"></span>`}</span>
<h3>${e(item.name)}</h3>
${
  item.note || item.text || item.tags.length
    ? `<div class="row-text">
${item.note ? `<p class="note">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>`
    : ""
}
${photo}
</li>`;
          })
          .join("")}</ol>
</div>
</div>
</section>`
      : "",

    features: has.features
      ? `<section class="features" aria-labelledby="features">
<div class="wrap">
<div class="sheet">
<div class="cell head">
${label(name("features"))}
${eyebrow(features.eyebrow, features.title)}
<h2 id="features">${e(features.title || name("features"))}</h2>
${features.lead ? `<p class="lead">${e(features.lead)}</p>` : ""}
</div>
<ol class="cells count-${features.list.length}">${features.list.map((row) => `<li class="cell"><h3>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>
</div>
</div>
</section>`
      : "",

    gallery: has.gallery
      ? `<section class="gallery" aria-labelledby="gallery">
<div class="wrap">
<div class="sheet">
<div class="cell head">${label(name("gallery"))}<h2 id="gallery">${ctx.galleryTitle}</h2></div>
<ul class="shots count-${shots.length}">${shots.map((item) => `<li class="cell">${item}</li>`).join("")}</ul>
</div>
</div>
</section>`
      : "",

    story: has.story
      ? `<section class="story" aria-labelledby="story">
<div class="wrap">
<div class="sheet story-sheet${storyPhoto ? " has-photo" : ""}">
<div class="cell story-main">
${label(name("story"))}
${eyebrow(story.eyebrow, story.title)}
<h2 id="story">${e(story.title || name("story"))}</h2>
${story.quote.length ? `<p class="quote">${story.quote.map((line) => `<span><mark>${e(line)}</mark></span>`).join("")}</p>` : ""}
<div class="prose">${paragraphs(story.text)}</div>
</div>
${storyPhoto ? `<div class="cell shot">${storyPhoto}</div>` : ""}
</div>
</div>
</section>`
      : "",

    contact: has.contact
      ? `<section class="contact" aria-labelledby="contact">
<div class="wrap">
<div class="sheet contact-sheet">
<div class="cell contact-head">
${label(name("contact"))}
<h2 id="contact">${e(content.contact.title || "聯絡資訊")}</h2>
${content.contact.text ? `<p class="lead">${e(content.contact.text)}</p>` : ""}
</div>
${info(content)}
${action(content) ? `<p class="call">${action(content)}</p>` : ""}
</div>
</div>
</section>`
      : "",

    footer: `<footer class="bottom">
<div class="wrap">
<div class="sheet bar">
<p class="cell foot-brand">${e(content.name)}</p>
${nav(ctx, "頁尾選單", false)}
</div>
${credit(ctx)}
</div>
</footer>`,
  };
}

export const CSS = `
.p-signal{--bg:#ecebe4;--cell:#f7f6f1;--ink:#111111;--muted:#4c4b45;--hi:#ffd400;--on-hi:#111111;--tint:#e1dfd5}
.p-blueprint{--bg:#0d2f73;--cell:#123c8c;--ink:#f1f5ff;--muted:#bccbee;--hi:#ffd84a;--on-hi:#0b204e;--tint:#0f3379}
.p-brick{--bg:#eae3da;--cell:#f8f3ec;--ink:#2a1612;--muted:#5e4840;--hi:#ff7a4d;--on-hi:#2a1612;--tint:#e0d6ca}
${Array.from({ length: 16 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.site{--disp:"Noto Sans TC","PingFang TC","Microsoft JhengHei",var(--sys);--ring:var(--hi);font-family:var(--disp);background:var(--bg);color:var(--ink);line-height:1.75}
.site :is(h1,h2,h3){font-weight:900;line-height:1.15}
.wrap{max-width:76rem}
.sheet{display:grid;gap:2px;background:var(--ink);border:2px solid var(--ink)}
.cell{background:var(--cell);padding:1.75rem 2rem;min-width:0}
.label,.eyebrow{font-size:.8125rem;font-weight:700;letter-spacing:.2em}
.label{display:inline-block;background:var(--ink);color:var(--cell);padding:.125rem .625rem;margin-bottom:1rem}
.eyebrow{color:var(--muted)}
.box{flex:none;position:relative;display:inline-block;width:1.375rem;height:1.375rem;border:2px solid currentColor;background:var(--cell)}
.box::after{content:"";position:absolute;left:.3125rem;top:.0625rem;width:.4375rem;height:.8125rem;border:solid var(--ink);border-width:0 3px 3px 0;transform:rotate(40deg)}

.top{padding-top:1.5rem}
.bar{grid-template-columns:minmax(0,1fr) auto}
.brand,.foot-brand{display:flex;align-items:center;padding:.75rem 1.5rem;font-weight:900;font-size:1.1875rem;text-decoration:none;letter-spacing:.04em}
.bar nav{display:flex;gap:2px}
.bar nav a{display:flex;align-items:center;min-height:3.25rem;padding:0 1.25rem;background:var(--cell);text-decoration:none;font-weight:700;font-size:.9375rem;white-space:nowrap}
.bar nav a:hover{background:var(--tint)}
.bar nav a.key{background:var(--hi);color:var(--on-hi)}

.hero{padding-top:2px}
.hero .sheet{border-top:0}
.hero-sheet{grid-template-columns:minmax(0,1fr)}
.hero-sheet.has-list{grid-template-columns:minmax(0,8fr) minmax(0,4fr)}
.title{display:grid;gap:1.25rem;justify-items:start;align-content:center;padding:4rem 2.5rem 3.5rem}
.hero h1{font-size:min(6rem,calc((min(100vw,76rem) - 3rem) * .6 / var(--u)));letter-spacing:-.01em;text-wrap:nowrap;white-space:nowrap}
.hero-sheet:not(.has-list) h1{font-size:min(7rem,calc((min(100vw,76rem) - 8rem) / var(--u)))}
.hero .lead{font-size:1.125rem;max-width:32em;color:var(--muted)}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.5rem}
.button{display:inline-flex;align-items:center;min-height:3.25rem;padding:0 1.5rem;background:var(--ink);color:var(--cell);font-weight:700;text-decoration:none;border:2px solid var(--ink)}
.button.ghost{background:transparent;color:var(--ink)}
.button:hover{background:var(--hi);color:var(--on-hi)}
.checks{background:var(--hi);color:var(--on-hi);display:flex;flex-direction:column;align-items:flex-start;padding-top:2rem}
.checks .label{background:var(--on-hi);color:var(--hi)}
.checks ul{display:grid;gap:.875rem;margin:auto 0}
.checks li{display:flex;align-items:center;gap:.875rem;font-weight:900;font-size:1.375rem;line-height:1.3}
.checks .box{background:transparent}
.checks .box::after{border-color:var(--on-hi)}
.hero .shot{grid-column:1/-1;padding:0}
.hero .shot .photo{aspect-ratio:5/2}

.items,.features,.gallery,.story,.contact{padding-top:3.5rem}
.head{display:grid;justify-items:start;gap:.25rem}
.head .label{margin-bottom:.75rem}
.head h2,.story h2,.contact h2{font-size:clamp(1.875rem,3.6vw,2.75rem)}
.head .lead{color:var(--muted);max-width:38em;margin-top:.5rem}
.rows{display:grid;gap:2px}
.rows>li{display:grid;grid-template-columns:3rem minmax(0,15rem) minmax(0,1fr);gap:1rem 2rem;align-items:start;padding:1.625rem 2rem}
.rows>li.has-photo{grid-template-columns:3rem minmax(0,15rem) minmax(0,1fr) 11rem}
.glyph{display:grid;place-items:center;width:3rem;height:3rem;color:var(--ink)}
.glyph .icon{width:2.5rem;height:2.5rem}
.glyph .box{width:1.75rem;height:1.75rem}
.glyph .box::after{left:.4375rem;top:.125rem;width:.5625rem;height:1rem}
.rows h3{font-size:1.5rem;padding-top:.5rem}
.row-text{display:grid;gap:.5rem;padding-top:.5rem}
.row-text .note{font-weight:700;font-size:.875rem;letter-spacing:.08em}
.row-text .text{color:var(--muted);max-width:36em}
.rows .photo{aspect-ratio:4/3}
.tags li{font-size:.8125rem;font-weight:700;padding:0 .5rem;background:var(--hi);color:var(--on-hi)}

.cells{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px}
.cells.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.cells.count-1{grid-template-columns:minmax(0,1fr)}
.cells>li{display:grid;gap:.625rem;align-content:start;border-top:.5rem solid var(--ink)}
.cells h3{font-size:1.5rem}
.cells p{color:var(--muted)}

.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px}
.shots>li{padding:.75rem}
.shots .photo{aspect-ratio:4/3}
.shots.count-1{grid-template-columns:minmax(0,1fr)}
.shots.count-1 .photo{aspect-ratio:21/9}
.shots.count-2,.shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.shots.count-5>li:nth-child(-n+2){grid-column:span 3}
.shots.count-5{grid-template-columns:repeat(6,minmax(0,1fr))}
.shots.count-5>li:nth-child(n+3){grid-column:span 2}

.story-sheet.has-photo{grid-template-columns:minmax(0,8fr) minmax(0,4fr)}
.story-main{display:grid;justify-items:start;gap:.5rem;padding-bottom:2.5rem}
.story .label{margin-bottom:.5rem}
.quote{font-weight:900;font-size:clamp(2rem,4.4vw,3.5rem);line-height:1.3;margin:.75rem 0 .5rem}
.quote mark{background:linear-gradient(transparent 58%,var(--hi) 0);color:inherit;padding:0 .1em}
.p-blueprint .quote mark{background:var(--hi);color:var(--on-hi)}
.prose{display:grid;gap:1em;max-width:36em;font-size:1.0625rem;line-height:1.95;color:var(--muted)}
.story .shot{padding:0}
.story .shot .photo{height:100%;min-height:20rem}

.contact{padding-bottom:4rem}
.contact-sheet{grid-template-columns:minmax(0,5fr) minmax(0,7fr)}
.contact-head{display:grid;justify-items:start;align-content:start;gap:.5rem}
.contact .lead{color:var(--muted)}
.info{display:grid;gap:2px;background:var(--ink)}
.info div{display:grid;grid-template-columns:8.5rem minmax(0,1fr);gap:2px}
.info dt{background:var(--tint);padding:1rem 1.25rem;font-weight:700;font-size:.875rem;letter-spacing:.12em;display:flex;align-items:center}
.info dd{background:var(--cell);padding:1rem 1.25rem;font-weight:700;font-size:1.1875rem;line-height:1.5}
.info a{text-underline-offset:.25em;text-decoration-thickness:2px}
.call{grid-column:1/-1;display:grid}
.call .button{justify-content:center;min-height:4.5rem;font-size:1.375rem;font-weight:900;background:var(--hi);color:var(--on-hi);border:0}
.call .button:hover{background:var(--ink);color:var(--hi)}

.bottom{padding:0 0 2.5rem}
.bottom .bar nav a{font-weight:400;font-size:.875rem}
.credit{margin-top:1rem;color:var(--muted)}

@media (max-width:60rem){
.rows>li,.rows>li.has-photo{grid-template-columns:3rem minmax(0,1fr)}
.rows .row-text{grid-column:2}
.rows .photo{grid-column:2;max-width:20rem}
.bottom .bar{grid-template-columns:minmax(0,1fr)}
.bottom .bar nav{flex-wrap:wrap}
.bottom .bar nav a{flex:1 1 auto}
}
@media (max-width:46rem){
.cell{padding:1.375rem 1.25rem}
.top{padding-top:1rem}
.bar nav a:not(.key){display:none}
.bottom .bar nav a:not(.key){display:flex}
.brand,.foot-brand{padding:.5rem 1.125rem;font-size:1.0625rem}
.hero-sheet.has-list,.story-sheet.has-photo,.contact-sheet{grid-template-columns:minmax(0,1fr)}
.title{padding:2.5rem 1.25rem 2.25rem}
.hero h1,.hero-sheet:not(.has-list) h1{font-size:min(4rem,calc((100vw - 5.25rem) / var(--u)))}
.checks ul{margin:0}
.checks li{font-size:1.25rem}
.hero .shot .photo{aspect-ratio:16/10}
.items,.features,.gallery,.story,.contact{padding-top:2rem}
.rows>li,.rows>li.has-photo{grid-template-columns:2.25rem minmax(0,1fr);gap:.5rem 1rem;padding:1.375rem 1.25rem}
.glyph{width:2.25rem;height:2.25rem}
.glyph .icon{width:2rem;height:2rem}
.rows h3{font-size:1.375rem;padding-top:.25rem}
.row-text{padding-top:0}
.cells,.cells.count-2{grid-template-columns:minmax(0,1fr)}
.shots,.shots.count-5{grid-template-columns:repeat(2,minmax(0,1fr))}
.shots>li:nth-child(n),.shots.count-5>li:nth-child(n){grid-column:auto;padding:.375rem}
.shots.count-1{grid-template-columns:minmax(0,1fr)}
.shots.count-1 .photo{aspect-ratio:4/3}
.story .shot .photo{min-height:0;aspect-ratio:16/10}
.info div{grid-template-columns:6.5rem minmax(0,1fr)}
.info dt,.info dd{padding:.875rem 1rem}
.info dd{font-size:1.0625rem}
.call .button{min-height:4rem;font-size:1.25rem}
}
`;
