import { action, credit, e, eyebrow, galleryShots, heroShot, info, itemShot, jumps, nav, paragraphs, spans, storyShot, tags, widest } from "./parts.js";

// 小報（餐飲）：整個畫面是一塊鮮豔的顏色，圓體的大字塞滿，照片像貼紙一樣歪歪地貼上去。
// 特色是一左一右的對話框，品項是大小不一的色塊。大膽的地方是顏色與歪斜；字和間距都很規矩。
export const ORDER = ["items", "features", "gallery", "story", "contact"];

export function render(ctx) {
  const { content, has } = ctx;
  const { hero, features, items, story } = content;
  const shot = heroShot(ctx, { width: 1000, height: 1000 }, "sticker");
  const shots = galleryShots(ctx);
  const storyPhoto = storyShot(ctx, { width: 900, height: 900 });
  const links = jumps(ctx);

  return {
    header: `<header class="top">
<div class="wrap">
<div class="bar">
<a class="brand" href="#top">${e(content.name)}</a>
${nav(ctx)}
</div>
</div>
</header>`,

    hero: `<section class="hero${shot ? " has-photo" : ""}" id="top">
<div class="wrap">
<div class="hero-text">
${hero.eyebrow ? `<p class="eyebrow tape">${e(hero.eyebrow)}</p>` : ""}
<h1 class="u-${widest(hero.headline)}">${spans(hero.headline)}</h1>
${hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : ""}
${links ? `<p class="buttons">${links}</p>` : ""}
</div>
${shot || `<div class="shapes" aria-hidden="true"><span></span><span></span><span></span></div>`}
</div>
</section>`,

    items: has.items
      ? `<section class="items" aria-labelledby="items">
<div class="wrap">
<div class="head">
${eyebrow(items.eyebrow, items.title)}
<h2 id="items">${e(items.title || ctx.words.items)}</h2>
${items.lead ? `<p class="lead">${e(items.lead)}</p>` : ""}
</div>
<ol class="bento count-${items.list.length}">${items.list
          .map((item) => {
            const photo = itemShot(ctx, item, { width: 800, height: 600 });
            return `<li${photo ? ' class="has-photo"' : ""}>
${photo}
<h3>${e(item.name)}</h3>
${item.note ? `<p class="note">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</li>`;
          })
          .join("")}</ol>
</div>
</section>`
      : "",

    features: has.features
      ? `<section class="features" aria-labelledby="features">
<div class="wrap">
<div class="head">
${eyebrow(features.eyebrow, features.title)}
<h2 id="features">${e(features.title || ctx.words.features)}</h2>
${features.lead ? `<p class="lead">${e(features.lead)}</p>` : ""}
</div>
<ol class="bubbles">${features.list.map((row) => `<li><h3>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>
</div>
</section>`
      : "",

    gallery: has.gallery
      ? `<section class="gallery" aria-labelledby="gallery">
<div class="wrap">
<div class="head"><h2 id="gallery">${ctx.galleryTitle}</h2></div>
<ul class="shots count-${shots.length}">${shots.map((item) => `<li>${item}</li>`).join("")}</ul>
</div>
</section>`
      : "",

    story: has.story
      ? `<section class="story${storyPhoto ? " has-photo" : ""}" aria-labelledby="story">
<div class="wrap">
<div class="story-main">
${eyebrow(story.eyebrow, story.title)}
<h2 id="story">${e(story.title || ctx.words.story)}</h2>
${story.quote.length ? `<p class="quote">${spans(story.quote)}</p>` : ""}
<div class="prose">${paragraphs(story.text)}</div>
</div>
${storyPhoto ? `<div class="polaroid">${storyPhoto}<p aria-hidden="true">${e(content.name)}</p></div>` : ""}
</div>
</section>`
      : "",

    contact: has.contact
      ? `<section class="contact" aria-labelledby="contact">
<div class="wrap">
<div class="contact-head">
<h2 id="contact">${e(content.contact.title || "聯絡資訊")}</h2>
${content.contact.text ? `<p class="lead">${e(content.contact.text)}</p>` : ""}
${action(content) ? `<p class="buttons">${action(content)}</p>` : ""}
</div>
${info(content)}
</div>
</section>`
      : "",

    footer: `<footer class="bottom">
<div class="wrap">
<p class="foot-brand">${e(content.name)}</p>
${nav(ctx, "頁尾選單", false)}
${credit(ctx)}
</div>
</footer>`,
  };
}

export const CSS = `
.p-tomato{--bg:#fff3dc;--ink:#241a12;--p:#e2412b;--on-p:#fff3dc;--a:#ffc83d;--on-a:#241a12;--b:#2346d6;--on-b:#fff3dc;--c:#f7a8c4;--on-c:#241a12}
.p-lemon{--bg:#fffaf0;--ink:#1b1a3a;--p:#ffd23f;--on-p:#1b1a3a;--a:#2a3bd9;--on-a:#fffaf0;--b:#ff5c39;--on-b:#1b1a3a;--c:#bfe7d2;--on-c:#1b1a3a}
.p-mint{--bg:#fff6e4;--ink:#20241f;--p:#12805f;--on-p:#fff6e4;--a:#ff9fb5;--on-a:#2b1420;--b:#2b1420;--on-b:#fff6e4;--c:#ffd66b;--on-c:#20241f}
${Array.from({ length: 16 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.site{--disp:"Chiron GoRound TC","jf-openhuninn-2.0","Yuanti TC","PingFang TC",var(--sys);--ring:var(--ink);font-family:var(--disp);font-weight:500;background:var(--bg);color:var(--ink);line-height:1.75}
.site :is(h1,h2,h3){font-weight:900;line-height:1.12}
.eyebrow{font-weight:900;letter-spacing:.14em;font-size:.9375rem}

.top{position:absolute;inset:1rem 0 auto;z-index:5}
.bar{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:3.5rem;padding:.25rem .5rem .25rem 1.5rem;background:var(--bg);color:var(--ink);border:3px solid var(--ink);border-radius:999px}
.brand{font-weight:900;font-size:1.1875rem;text-decoration:none;min-width:0;line-height:1.35}
.top nav{flex:none;display:flex;gap:.25rem;font-size:.9375rem;font-weight:900}
.top nav a{display:inline-flex;align-items:center;min-height:2.75rem;padding:0 1rem;border-radius:999px;text-decoration:none;white-space:nowrap}
.top nav a:hover{background:var(--a);color:var(--on-a)}
.top nav a.key{background:var(--ink);color:var(--bg)}

.hero{position:relative;background:var(--p);color:var(--on-p);padding:8.5rem 0 5rem}
.hero .wrap{display:grid;grid-template-columns:minmax(0,1fr);gap:2rem 3rem;align-items:center}
.hero.has-photo .wrap{grid-template-columns:minmax(0,7fr) minmax(0,5fr)}
.hero-text{display:grid;gap:1.5rem;justify-items:start;min-width:0}
.tape{background:var(--a);color:var(--on-a);padding:.375rem 1rem;transform:rotate(-3deg);border-radius:.25rem}
.hero h1{font-size:min(8.5rem,calc((min(100vw,72rem) - 3rem) / var(--u)));letter-spacing:-.01em;text-wrap:nowrap;white-space:nowrap}
.hero.has-photo h1{font-size:min(7rem,calc((min(100vw,72rem) - 3rem) * .58 / var(--u)))}
.hero .lead{font-size:1.25rem;max-width:30em}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem}
.button{display:inline-flex;align-items:center;min-height:3.5rem;padding:0 1.75rem;border-radius:999px;background:var(--ink);color:var(--bg);font-weight:900;font-size:1.0625rem;text-decoration:none;border:3px solid var(--ink);transition:transform .15s}
.button.ghost{background:transparent;color:inherit;border-color:currentColor}
.button:hover{transform:rotate(-2deg) scale(1.03)}
.sticker{aspect-ratio:1;border:.625rem solid var(--bg);border-radius:2.5rem;transform:rotate(4deg);box-shadow:.75rem .75rem 0 var(--ink);margin-bottom:-9rem;background:var(--a)}
.shapes{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.shapes span{position:absolute;display:block}
.shapes span:nth-child(1){right:-5rem;top:5rem;width:22rem;height:22rem;border-radius:50%;background:var(--a)}
.shapes span:nth-child(2){right:11rem;bottom:-7rem;width:17rem;height:17rem;border-radius:3rem;background:var(--b);transform:rotate(18deg)}
.shapes span:nth-child(3){right:3rem;bottom:5rem;width:8rem;height:8rem;border-radius:50%;background:var(--c)}
.hero:not(.has-photo) .hero-text{position:relative;z-index:1;max-width:60rem}

.head{display:grid;gap:.5rem;margin-bottom:2.5rem;max-width:40rem}
.head h2,.story h2,.contact h2{font-size:clamp(2.25rem,5vw,4rem)}
.head .lead{font-size:1.125rem}

.items{padding:7rem 0 5rem}
.hero.has-photo+.items{padding-top:12rem}
.bento{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1.25rem}
.bento>li{grid-column:span 2;display:flex;flex-direction:column;align-items:flex-start;gap:.625rem;padding:2rem;border-radius:2rem;min-height:13rem;background:var(--a);color:var(--on-a)}
.bento>li:nth-child(4n+2){background:var(--b);color:var(--on-b);border-radius:2rem 2rem 2rem 6rem}
.bento>li:nth-child(4n+3){background:var(--c);color:var(--on-c);border-radius:6rem 2rem 2rem 2rem}
.bento>li:nth-child(4n+4){background:var(--p);color:var(--on-p)}
.bento.count-1>li{grid-column:span 6}
.bento.count-2>li,.bento.count-4>li{grid-column:span 3}
.bento.count-5>li:nth-child(-n+2){grid-column:span 3}
.bento h3{font-size:clamp(1.75rem,3.2vw,2.75rem);margin-top:auto}
.bento .note{font-weight:900;font-size:.9375rem;letter-spacing:.06em;order:-1}
.bento .text{font-size:1.0625rem;max-width:26em}
.bento .photo{order:-2;aspect-ratio:4/3;border-radius:1.25rem;border:3px solid currentColor;margin-bottom:.5rem}
.tags li{font-weight:900;font-size:.8125rem;padding:.125rem .75rem;border-radius:999px;border:2px solid currentColor}

.features{padding:3rem 0 6rem}
.bubbles{display:grid;gap:1.25rem}
.bubbles li{position:relative;justify-self:start;max-width:min(100%,46rem);padding:1.5rem 2.25rem 1.625rem;border-radius:2.25rem 2.25rem 2.25rem .5rem;border:3px solid var(--ink);background:var(--bg)}
.bubbles li:nth-child(2n){justify-self:end;border-radius:2.25rem 2.25rem .5rem 2.25rem;background:var(--ink);color:var(--bg)}
.bubbles h3{font-size:clamp(1.5rem,2.8vw,2.125rem);margin-bottom:.375rem}
.bubbles p{font-size:1.0625rem}

.gallery{padding:0 0 6rem}
.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2rem}
.shots .photo{aspect-ratio:1;border:.5rem solid var(--bg);border-radius:2rem;box-shadow:.5rem .5rem 0 var(--ink);outline:3px solid var(--ink)}
.shots li:nth-child(2n+1){transform:rotate(-2.5deg)}
.shots li:nth-child(2n){transform:rotate(2deg)}
.shots.count-1{grid-template-columns:minmax(0,34rem)}
.shots.count-2,.shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}

.story{background:var(--a);color:var(--on-a);padding:6rem 0}
.story .wrap{display:grid;gap:3rem 4rem;align-items:center}
.story.has-photo .wrap{grid-template-columns:minmax(0,7fr) minmax(0,5fr)}
.story-main{display:grid;gap:1.25rem;justify-items:start}
.story h2{font-size:1.125rem;letter-spacing:.14em;padding:.25rem 1rem;border-radius:999px;border:3px solid currentColor}
.quote{font-weight:900;font-size:clamp(2.5rem,6vw,4.75rem);line-height:1.12}
.prose{display:grid;gap:1em;max-width:32em;font-size:1.125rem;line-height:1.9}
.polaroid{background:var(--bg);color:var(--ink);padding:.875rem .875rem 0;transform:rotate(-3deg);box-shadow:.75rem .75rem 0 var(--ink);border:3px solid var(--ink)}
.polaroid .photo{aspect-ratio:1}
.polaroid p{font-weight:900;text-align:center;padding:.75rem 0;font-size:1.0625rem;line-height:1.4}

.contact{background:var(--b);color:var(--on-b);padding:6rem 0}
.contact .wrap{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:3rem 4rem;align-items:start}
.contact-head{display:grid;gap:1.25rem;justify-items:start}
.contact .lead{font-size:1.125rem}
.contact .button{background:var(--a);color:var(--on-a);border-color:var(--a)}
.info{display:grid;gap:.75rem}
.info div{display:grid;grid-template-columns:7rem minmax(0,1fr);gap:1rem;align-items:baseline;padding:1rem 1.5rem;border-radius:1.5rem;background:color-mix(in srgb,var(--on-b) 12%,transparent)}
.info dt{font-weight:900;font-size:.9375rem;letter-spacing:.08em;opacity:.85}
.info dd{font-weight:900;font-size:1.25rem;line-height:1.5}
.info a{text-underline-offset:.25em;text-decoration-thickness:3px}

.bottom{background:var(--ink);color:var(--bg);padding:2.5rem 0 3rem}
.bottom .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 2rem}
.foot-brand{font-weight:900;font-size:1.375rem;min-width:0}
.bottom nav{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;font-weight:900;font-size:.9375rem}
.bottom nav a{text-decoration:none;display:inline-flex;align-items:center;min-height:2.75rem}
.credit{flex-basis:100%;opacity:.75;font-family:var(--sys)}

@media (max-width:56rem){
.hero.has-photo .wrap,.story.has-photo .wrap,.contact .wrap{grid-template-columns:minmax(0,1fr)}
.hero.has-photo h1{font-size:min(7rem,calc((100vw - 3rem) / var(--u)))}
.sticker{max-width:26rem;justify-self:end;margin-bottom:-8rem}
.bento>li,.bento.count-5>li:nth-child(-n+2){grid-column:span 3}
.bento>li:last-child:nth-child(odd){grid-column:span 6}
.polaroid{max-width:24rem;justify-self:center}
.shots{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:40rem){
.top{inset:.75rem 0 auto}
.bar{min-height:3.25rem;padding:.1875rem .25rem .1875rem 1.125rem}
.top nav a:not(.key){display:none}
.hero{padding:6.5rem 0 3rem}
.hero h1,.hero.has-photo h1{font-size:min(4.5rem,calc((100vw - 2.5rem) / var(--u)))}
.hero .lead{font-size:1.125rem}
.sticker{width:78%;border-radius:2rem;margin-bottom:-7rem;border-width:.5rem;box-shadow:.5rem .5rem 0 var(--ink)}
.shapes span:nth-child(1){width:11rem;height:11rem;right:-3.5rem;top:4rem}
.shapes span:nth-child(2){width:8rem;height:8rem;right:1rem;bottom:-4rem;border-radius:1.5rem}
.shapes span:nth-child(3){display:none}
.items{padding:4.5rem 0 3.5rem}
.hero.has-photo+.items{padding-top:9.5rem}
.bento{gap:.875rem}
.bento>li,.bento.count-5>li:nth-child(-n+2),.bento.count-2>li,.bento.count-4>li{grid-column:span 6;min-height:0;padding:1.625rem 1.5rem}
.bento h3{margin-top:0}
.features{padding:2rem 0 4rem}
.bubbles li{padding:1.25rem 1.5rem 1.375rem;max-width:94%}
.gallery{padding:0 0 4rem}
.shots{gap:1.125rem}
.shots .photo{border-width:.3125rem;border-radius:1.25rem;box-shadow:.3125rem .3125rem 0 var(--ink)}
.story,.contact{padding:4rem 0}
.polaroid{max-width:86%}
.info div{grid-template-columns:minmax(0,1fr);gap:.125rem;padding:.875rem 1.25rem}
.button{flex:1 1 auto;justify-content:center}
}
`;
