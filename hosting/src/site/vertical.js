import { action, credit, e, eyebrow, first, galleryShots, heroShot, info, itemShot, jumps, nav, paragraphs, spans, storyShot, tags, units, widest } from "./parts.js";

// 直書（餐飲）：第一個畫面是直排的大標題配一張直的照片，店名刻成一顆印章；
// 特色從右到左直排著讀，品項是一塊一塊的木牌。這個風格大膽的地方只有一個：直排。其餘都很安靜。
export const ORDER = ["features", "items", "gallery", "story", "contact"];

// 印章：四個字以內而且都是中文字就整個名字刻上去（兩個字一行），不然只刻第一個字。
const seal = (name) => {
  const chars = [...name];
  const whole = chars.length <= 4 && chars.every((ch) => /\p{Script=Han}/u.test(ch));
  return `<span class="seal s-${whole ? chars.length : 1}" aria-hidden="true">${whole ? e(name) : first(name)}</span>`;
};

// 區塊的標題：短的直排放在旁邊，長的橫排放在上面。
const side = (block, id, fallback = "") => {
  const title = block.title || fallback;
  return `<div class="side${units(title) > 10 ? " long" : ""}">
${eyebrow(block.eyebrow, title)}
<h2 id="${id}">${e(title)}</h2>
</div>`;
};

export function render(ctx) {
  const { content, has } = ctx;
  const { hero, features, items, story } = content;
  const shot = heroShot(ctx, { width: 960, height: 1280 });
  const shots = galleryShots(ctx, { width: 720, height: 960 });
  const storyPhoto = storyShot(ctx, { width: 840, height: 1120 });
  const links = jumps(ctx, "more");

  return {
    header: `<header class="top">
<div class="wrap">
<a class="brand" href="#top">${e(content.name)}</a>
${nav(ctx)}
</div>
</header>`,

    hero: `<section class="hero${shot ? " has-photo" : ""}" id="top">
<div class="hero-grid">
${shot}
<div class="hero-v">
<h1 class="u-${widest(hero.headline)} l-${hero.headline.length}">${spans(hero.headline)}</h1>
<div class="hero-sign">${eyebrow(hero.eyebrow)}${seal(content.name)}</div>
</div>
${
  hero.lead || links
    ? `<div class="hero-foot">
${hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : ""}
${links ? `<p class="links">${links}</p>` : ""}
</div>`
    : ""
}
</div>
</section>`,

    features: has.features
      ? `<section class="features sec rtl" aria-labelledby="features">
<div class="wrap">
${side(features, "features", ctx.words.features)}
<div class="sec-body">
${features.lead ? `<p class="lead">${e(features.lead)}</p>` : ""}
<ol class="columns">${features.list.map((row) => `<li><h3${units(row.title) > 9 ? ' class="small"' : ""}>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>
</div>
</div>
</section>`
      : "",

    items: has.items
      ? `<section class="items sec" aria-labelledby="items">
<div class="wrap">
${side(items, "items", ctx.words.items)}
<div class="sec-body">
${items.lead ? `<p class="lead">${e(items.lead)}</p>` : ""}
<ol class="menu count-${items.list.length}">${items.list
          .map((item) => {
            const photo = itemShot(ctx, item, { width: 800, height: 600 });
            return `<li>
<h3 class="plaque${units(item.name) > 8 ? " small" : ""}">${e(item.name)}</h3>
${
  photo || item.note || item.text || item.tags.length
    ? `<div class="menu-body">
${photo}
${item.note ? `<p class="note">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>`
    : ""
}
</li>`;
          })
          .join("")}</ol>
</div>
</div>
</section>`
      : "",

    gallery: has.gallery
      ? `<section class="gallery sec" aria-labelledby="gallery">
<div class="wrap">
${side({ title: ctx.galleryTitle, eyebrow: "" }, "gallery")}
<div class="sec-body">
<ul class="shots count-${shots.length}">${shots.map((item) => `<li>${item}</li>`).join("")}</ul>
</div>
</div>
</section>`
      : "",

    story: has.story
      ? `<section class="story sec${storyPhoto ? " has-photo" : ""}" aria-labelledby="story">
<div class="wrap">
${side(story, "story", ctx.words.story)}
<div class="sec-body">
${story.quote.length ? `<p class="quote">${spans(story.quote)}</p>` : ""}
<div class="prose">${paragraphs(story.text)}</div>
${storyPhoto}
</div>
</div>
</section>`
      : "",

    contact: has.contact
      ? `<section class="contact sec" aria-labelledby="contact">
<div class="wrap">
${side({ title: content.contact.title || "聯絡資訊", eyebrow: "" }, "contact")}
<div class="sec-body">
${content.contact.text ? `<p class="lead">${e(content.contact.text)}</p>` : ""}
${info(content)}
${action(content) ? `<p class="act">${action(content)}</p>` : ""}
</div>
</div>
</section>`
      : "",

    footer: `<footer class="bottom">
<div class="wrap">
<p class="foot-brand">${seal(content.name)}<span>${e(content.name)}</span></p>
${nav(ctx, "頁尾選單", false)}
${credit(ctx)}
</div>
</footer>`,
  };
}

export const CSS = `
.p-washi{--bg:#f5f1e8;--ink:#23201b;--muted:#5d564b;--line:#cfc6b4;--seal:#b3261e;--on-seal:#fbf7ee;--band:#e9e2d2;--on-band:#23201b;--band-muted:#5d564b;--band-line:#cbbfa8;--wood:#fbf8f1}
.p-aizome{--bg:#eef0f0;--ink:#14263d;--muted:#4b5a6c;--line:#c4ccd3;--seal:#a8322a;--on-seal:#f6f1ea;--band:#1b2f4b;--on-band:#eef1f3;--band-muted:#b4c0cf;--band-line:#3b5173;--wood:#f9fafa}
.p-matcha{--bg:#f2f2e4;--ink:#262f1d;--muted:#566049;--line:#cdd0b4;--seal:#a4401c;--on-seal:#f8f3e6;--band:#33422a;--on-band:#eff1df;--band-muted:#bcc6a6;--band-line:#566847;--wood:#fafaf0}
${Array.from({ length: 16 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.site{--disp:"Cactus Classical Serif","Noto Serif TC","Songti TC","PMingLiU",serif;--body:"Noto Serif TC","Songti TC","PMingLiU",serif;--ring:var(--seal);font-family:var(--body);background:var(--bg);color:var(--ink);line-height:1.95}
.site :is(h1,h2,h3){font-family:var(--disp);font-weight:400}
.wrap{max-width:74rem}

.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.5rem;min-height:4.25rem;border-bottom:1px solid var(--line)}
.brand{font-family:var(--disp);font-size:1.25rem;letter-spacing:.2em;text-decoration:none;min-width:0;line-height:1.35}
.top nav{flex:none;display:flex;gap:1.75rem;font-size:.9375rem;letter-spacing:.12em}
.top nav a{text-decoration:none;color:var(--muted);padding:.5rem 0;white-space:nowrap}
.top nav a.key{color:var(--ink);border-bottom:1px solid var(--seal)}
.top nav a:hover{color:var(--ink)}

.seal{flex:none;display:grid;place-items:center;background:var(--seal);color:var(--on-seal);font-family:var(--disp);line-height:1.12;letter-spacing:.04em;border-radius:.1875rem;writing-mode:vertical-rl;text-orientation:upright;padding:.3em .26em;font-size:1.125rem}
.seal.s-4{height:2.9em;width:2.9em;padding:.2em;align-content:center}
.seal.s-1{width:1.7em;height:1.7em;padding:0}

.hero-grid{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 3rem;max-width:74rem;margin:0 auto;padding:4.5rem 1.5rem 4rem;min-height:34rem;align-items:end}
.hero-grid>.hero-v{grid-column:2;grid-row:1;align-self:start}
.hero-grid>.hero-foot{grid-column:1;grid-row:1}
.hero:not(.has-photo) .hero-grid{background:repeating-linear-gradient(90deg,var(--line) 0 1px,transparent 1px 4.75rem) 1.5rem 4.5rem/min(34rem,45%) 13rem no-repeat}
.hero:not(.has-photo) h1{--h:30rem;--max:7rem}
.hero.has-photo .hero-grid{grid-template-columns:minmax(0,46fr) minmax(0,54fr);grid-template-rows:1fr auto;gap:0;max-width:90rem;padding:0;align-items:stretch}
.hero.has-photo .photo{grid-column:1;grid-row:1/3;min-height:42rem;height:100%}
.hero.has-photo .hero-v{grid-column:2;grid-row:1;padding:4rem clamp(1.5rem,5vw,5rem) 2.5rem}
.hero.has-photo .hero-foot{grid-column:2;grid-row:2;padding:0 clamp(1.5rem,5vw,5rem) 3.5rem}
.hero-v{display:flex;flex-direction:row-reverse;align-items:flex-start;gap:1.75rem}
.hero h1{writing-mode:vertical-rl;--h:34rem;--max:6rem;font-size:min(var(--max),calc(var(--h) / var(--u)));line-height:1.28;letter-spacing:.06em;text-wrap:nowrap;white-space:nowrap}
.hero h1.l-3{--max:5rem}
.hero-sign{writing-mode:vertical-rl;display:flex;align-items:center;gap:1.25rem;padding-top:.5rem}
.hero-sign .eyebrow{font-size:.9375rem;letter-spacing:.42em;color:var(--muted);white-space:nowrap}
.hero-sign .seal{font-size:1.375rem}
.hero-foot{display:grid;gap:1.25rem;max-width:23rem}
.hero .lead{font-size:1.0625rem;color:var(--muted)}
.links{display:flex;flex-wrap:wrap;gap:.5rem 2rem}
.more{display:inline-flex;align-items:center;min-height:2.75rem;text-decoration:none;letter-spacing:.14em;border-bottom:1px solid var(--ink);padding:0 .125rem}
.more.ghost{border-bottom-color:var(--line);color:var(--muted)}
.more:hover{color:var(--seal);border-bottom-color:var(--seal)}

.sec{padding:5.5rem 0}
.sec .wrap{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 clamp(2rem,6vw,5.5rem);align-items:start}
.sec.rtl .wrap{grid-template-columns:minmax(0,1fr) auto}
.sec.rtl .side{order:2}
.sec.rtl .side.long{order:0}
.side{writing-mode:vertical-rl;display:flex;gap:.75rem;align-items:flex-start}
.side h2{font-size:2.25rem;letter-spacing:.22em;line-height:1.2;white-space:nowrap}
.side h2::before{content:"";display:inline-block;inline-size:2.5rem;block-size:1px;background:var(--seal);margin-inline-end:1rem;vertical-align:middle;margin-block-end:.1em}
.side .eyebrow{font-size:.8125rem;letter-spacing:.4em;color:var(--muted);white-space:nowrap;padding-top:3.6rem}
.side.long{grid-column:1/-1;writing-mode:horizontal-tb;display:grid;gap:.25rem;margin-bottom:2.5rem}
.side.long h2{white-space:normal;letter-spacing:.12em;font-size:2rem}
.side.long .eyebrow{padding:0}
.sec-body{min-width:0}
.sec-body>.lead{color:var(--muted);max-width:34em;margin-bottom:2.5rem}

.features{border-top:1px solid var(--line)}
.features .sec-body{display:flex;flex-direction:row-reverse;gap:3rem;justify-content:flex-start}
.features .sec-body>.lead{writing-mode:vertical-rl;max-width:none;max-height:22rem;margin:0}
.columns{flex:1;display:flex;flex-direction:row-reverse;justify-content:space-between;gap:2rem}
.columns li{writing-mode:vertical-rl;height:24rem;display:flex;flex-direction:column;gap:1.25rem;padding-left:clamp(1rem,3vw,3rem);border-left:1px solid var(--line)}
.columns li:last-child{border-left:0}
.columns h3{font-size:2rem;letter-spacing:.14em;white-space:nowrap;line-height:1.3}
.columns h3.small{font-size:1.375rem;letter-spacing:.08em}
.columns p{color:var(--muted);font-size:1.0625rem;line-height:2.1;letter-spacing:.08em;max-inline-size:22rem}

.items{background:var(--band);color:var(--on-band)}
.items .side .eyebrow,.items .sec-body>.lead{color:var(--band-muted)}
.menu{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3.5rem 2.5rem}
.menu.count-1{grid-template-columns:minmax(0,1fr)}
.menu.count-2,.menu.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.menu>li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:1.5rem;align-items:start}
.plaque{position:relative;writing-mode:vertical-rl;background:var(--wood);color:var(--ink);font-size:2.125rem;letter-spacing:.2em;line-height:1;padding:2.75rem .62em 1.5rem;border-radius:.125rem;box-shadow:0 1px 0 rgba(0,0,0,.18),0 .625rem 1.25rem -.75rem rgba(0,0,0,.35);white-space:nowrap;min-height:13rem}
.plaque::before{content:"";position:absolute;top:.8rem;left:50%;width:.5rem;height:.5rem;margin-left:-.25rem;border-radius:50%;background:var(--band);box-shadow:inset 0 1px 1px rgba(0,0,0,.35)}
.plaque.small{font-size:1.1875rem;letter-spacing:.1em;padding-inline:.9em}
.menu-body{display:grid;gap:.625rem;padding-top:.375rem;border-top:1px solid var(--band-line)}
.menu-body .photo{aspect-ratio:4/3;margin-top:.875rem}
.menu-body .note{font-size:.9375rem;letter-spacing:.16em;color:var(--band-muted);padding-top:.5rem}
.menu-body .text{font-size:1.0625rem;line-height:2;padding-top:.375rem}
.menu-body .note+.text{padding-top:0}
.tags li{font-size:.8125rem;letter-spacing:.12em;padding:.0625rem .625rem;border:1px solid currentColor;color:var(--seal);border-radius:.125rem;background:var(--wood)}

.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.25rem}
.shots .photo{aspect-ratio:3/4}
.shots li:nth-child(3n+2){margin-top:3rem}
.shots.count-1{grid-template-columns:minmax(0,1fr)}
.shots.count-1 .photo{aspect-ratio:16/9}
.shots.count-2,.shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.shots.count-2 li:nth-child(n),.shots.count-4 li:nth-child(n){margin-top:0}
.shots.count-2 li:nth-child(2n),.shots.count-4 li:nth-child(2n){margin-top:3rem}

.story .sec-body{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2.5rem clamp(2rem,5vw,4.5rem);align-items:start}
.story.has-photo .sec-body{grid-template-columns:auto minmax(0,1fr) minmax(0,22rem)}
.story .quote{writing-mode:vertical-rl;font-family:var(--disp);font-size:clamp(2rem,3.4vw,2.75rem);letter-spacing:.14em;line-height:1.5;white-space:nowrap}
.prose{display:grid;gap:1.25em;max-width:32em;font-size:1.0625rem;line-height:2.15}
.story .photo{aspect-ratio:3/4}
.story .prose:first-child{grid-column:1/3}
.story:not(.has-photo) .prose:first-child{font-size:1.25rem;max-width:30em}

.contact{border-top:1px solid var(--line)}
.contact .sec-body{display:grid;gap:1.5rem;max-width:44rem}
.contact .sec-body>.lead{margin:0}
.info{border-top:1px solid var(--ink)}
.info div{display:grid;grid-template-columns:8rem minmax(0,1fr);gap:1rem;padding:1.125rem 0;border-bottom:1px solid var(--line)}
.info dt{color:var(--muted);letter-spacing:.18em;font-size:.9375rem;padding-top:.125rem}
.info dd{font-size:1.125rem}
.info a{text-underline-offset:.3em;text-decoration-thickness:1px}
.button{display:inline-flex;align-items:center;min-height:3.25rem;padding:0 1.75rem;background:var(--seal);color:var(--on-seal);text-decoration:none;letter-spacing:.2em;border-radius:.125rem}
.button:hover{filter:brightness(1.08)}

.bottom{border-top:1px solid var(--line);padding:2.5rem 0 3rem}
.bottom .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 2rem}
.foot-brand{display:flex;align-items:center;gap:.875rem;font-family:var(--disp);font-size:1.125rem;letter-spacing:.2em;min-width:0}
.bottom nav{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;font-size:.875rem;letter-spacing:.1em}
.bottom nav a{text-decoration:none;color:var(--muted);display:inline-flex;align-items:center;min-height:2.75rem}
.credit{flex-basis:100%;color:var(--muted)}

@media (max-width:60rem){
.menu{grid-template-columns:repeat(2,minmax(0,1fr))}
.story.has-photo .sec-body{grid-template-columns:auto minmax(0,1fr)}
.story .photo{grid-column:1/-1;aspect-ratio:16/10}
.columns li{height:19rem}
.columns p{max-inline-size:18rem}
}
@media (max-width:46rem){
.top nav a:not(.key){display:none}
.hero-grid,.hero.has-photo .hero-grid{grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;gap:0;padding:0;min-height:0;align-items:stretch}
.hero.has-photo .photo{grid-column:1;grid-row:1;min-height:0}
.hero-grid>.hero-v,.hero.has-photo .hero-v{grid-column:2;grid-row:1;min-height:27rem;padding:1.75rem 1.25rem;gap:.875rem}
.hero:not(.has-photo) .hero-v{grid-column:1/-1}
.hero-grid>.hero-foot,.hero.has-photo .hero-foot{grid-column:1/-1;grid-row:2;padding:1.75rem 1.25rem 2.5rem;max-width:none}
.hero h1{--h:22rem;--max:3.5rem;letter-spacing:.04em}
.hero h1.l-3{--max:2.75rem}
.hero-sign .eyebrow{font-size:.8125rem;letter-spacing:.3em}
.sec{padding:4rem 0}
.sec .wrap,.sec.rtl .wrap{grid-template-columns:minmax(0,1fr)}
.sec.rtl .side{order:0}
.side,.side.long{writing-mode:horizontal-tb;display:grid;gap:.25rem;margin-bottom:2rem}
.side h2,.side.long h2{font-size:1.75rem;letter-spacing:.16em;white-space:normal}
.side h2::before{inline-size:1.75rem;margin-inline-end:.75rem}
.side .eyebrow{padding:0}
.features .sec-body{display:block}
.features .sec-body>.lead{writing-mode:horizontal-tb;max-height:none;margin-bottom:1.5rem}
.columns{display:grid;gap:0}
.columns li{writing-mode:horizontal-tb;height:auto;gap:.375rem;padding:1.375rem 0;border-left:0;border-top:1px solid var(--line)}
.columns h3{white-space:normal;font-size:1.375rem}
.columns p{max-inline-size:none;line-height:1.95;letter-spacing:0}
.menu,.menu.count-2,.menu.count-4{grid-template-columns:minmax(0,1fr);gap:2.25rem}
.plaque{font-size:1.625rem;min-height:9rem;padding-top:2.25rem}
.shots,.shots.count-2,.shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
.shots li:nth-child(n){margin-top:0}
.shots li:nth-child(2n){margin-top:1.75rem}
.shots.count-1{grid-template-columns:minmax(0,1fr)}
.shots.count-1 li{margin-top:0}
.story .sec-body,.story.has-photo .sec-body{grid-template-columns:minmax(0,1fr);gap:2rem}
.story .quote{font-size:2rem;justify-self:end}
.story .prose:first-child{grid-column:auto}
.info div{grid-template-columns:6.5rem minmax(0,1fr)}
.button{width:100%;justify-content:center}
}
`;
