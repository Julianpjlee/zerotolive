import { action, credit, e, eyebrow, galleryShots, heroShot, info, itemShot, jumps, nav, paragraphs, spans, storyShot, tags, widest } from "./parts.js";

// 夜燈（餐飲）：深色的底，第一個畫面是滿版的照片，粗黑的宋體大字壓在照片下緣。
// 品項是一張真的菜單（一列一項、細線隔開），故事旁邊的照片染成單色。大膽的地方是第一個畫面，其餘只用細線。
export const ORDER = ["features", "items", "gallery", "story", "contact"];

const head = (block, id, fallback = "") => `<div class="head">
${eyebrow(block.eyebrow, block.title || fallback)}
<h2 id="${id}">${e(block.title || fallback)}</h2>
${block.lead ? `<p class="lead">${e(block.lead)}</p>` : ""}
</div>`;

export function render(ctx) {
  const { content, has } = ctx;
  const { hero, features, items, story } = content;
  const shot = heroShot(ctx, { width: 1600, height: 1000 });
  const shots = galleryShots(ctx);
  const storyPhoto = storyShot(ctx, { width: 880, height: 1100 }, "duo");
  const links = jumps(ctx);

  return {
    header: `<header class="top">
<div class="wrap">
<a class="brand" href="#top">${e(content.name)}</a>
${nav(ctx)}
</div>
</header>`,

    hero: `<section class="hero${shot ? " has-photo" : ""}" id="top">
${shot || `<span class="lamp" aria-hidden="true"></span>`}
<div class="wrap">
${eyebrow(hero.eyebrow)}
<h1 class="u-${widest(hero.headline)}">${spans(hero.headline)}</h1>
${hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : ""}
${links ? `<p class="buttons">${links}</p>` : ""}
</div>
</section>`,

    features: has.features
      ? `<section class="features" aria-labelledby="features">
<div class="wrap">
${head(features, "features", ctx.words.features)}
<ol class="strip count-${features.list.length}">${features.list.map((row) => `<li><h3>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>
</div>
</section>`
      : "",

    items: has.items
      ? `<section class="items" aria-labelledby="items">
<div class="wrap">
${head(items, "items", ctx.words.items)}
<ol class="menu">${items.list
          .map((item) => {
            const photo = itemShot(ctx, item, { width: 480, height: 480 });
            return `<li${photo ? ' class="has-photo"' : ""}>
<div class="menu-main">
<div class="menu-line"><h3>${e(item.name)}</h3>${item.note ? `<span class="dots" aria-hidden="true"></span><p class="note">${e(item.note)}</p>` : ""}</div>
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>
${photo}
</li>`;
          })
          .join("")}</ol>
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
${storyPhoto}
<div class="story-main">
${eyebrow(story.eyebrow, story.title)}
<h2 id="story">${e(story.title || ctx.words.story)}</h2>
${story.quote.length ? `<p class="quote">${spans(story.quote)}</p>` : ""}
<div class="prose">${paragraphs(story.text)}</div>
</div>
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
.p-ember{--bg:#14110e;--raise:#1d1915;--ink:#f3eadb;--muted:#b3a794;--line:#3a332b;--glow:#f0a737;--on-glow:#1a1208;--paper:#f3eadb;--on-paper:#1a1510;--paper-muted:#665a49;--paper-line:#cfc2ab}
.p-wine{--bg:#1f0d14;--raise:#2a131c;--ink:#f7e8e3;--muted:#c2a6a6;--line:#4a2532;--glow:#f4a08c;--on-glow:#2a0d12;--paper:#f7e8e3;--on-paper:#2a0f17;--paper-muted:#7a5560;--paper-line:#dcc3bf}
.p-pine{--bg:#0e1c18;--raise:#14261f;--ink:#e9efe6;--muted:#a3b3a8;--line:#28413a;--glow:#e6c86e;--on-glow:#16200f;--paper:#eaeede;--on-paper:#10201a;--paper-muted:#55665b;--paper-line:#c6cfba}
${Array.from({ length: 16 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.site{--disp:"Noto Serif TC","Songti TC","PMingLiU",serif;--ring:var(--glow);background:var(--bg);color:var(--ink)}
.site :is(h1,h2,h3){font-family:var(--disp);font-weight:900}
.eyebrow{font-size:.875rem;font-weight:700;letter-spacing:.3em;color:var(--glow)}

.top{position:absolute;inset:0 0 auto;z-index:5}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.5rem;min-height:5rem}
.brand{font-family:var(--disp);font-weight:900;font-size:1.375rem;letter-spacing:.08em;text-decoration:none;min-width:0;line-height:1.35}
.top nav{flex:none;display:flex;gap:2rem;font-size:.9375rem;letter-spacing:.08em}
.top nav a{text-decoration:none;padding:.5rem 0;white-space:nowrap;opacity:.85}
.top nav a:hover{opacity:1}
.top nav a.key{opacity:1;color:var(--glow);font-weight:700}

.hero{position:relative;display:flex;align-items:flex-end;min-height:min(46rem,92vh);padding:9rem 0 4.5rem;overflow:hidden}
.hero>.photo{position:absolute;inset:0;height:100%}
.hero>.photo::after{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(to top,var(--bg) 2%,color-mix(in srgb,var(--bg) 72%,transparent) 38%,color-mix(in srgb,var(--bg) 25%,transparent) 70%,color-mix(in srgb,var(--bg) 60%,transparent))}
.hero>.photo .stock-tag{top:5.5rem;bottom:auto;right:1.5rem}
.lamp{position:absolute;right:-12rem;top:-14rem;width:46rem;height:46rem;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--glow) 55%,transparent),color-mix(in srgb,var(--glow) 14%,transparent) 55%,transparent)}
.hero .wrap{position:relative;z-index:2;display:grid;gap:1.25rem;justify-items:start}
.hero h1{font-size:min(8rem,calc((min(100vw,72rem) - 3rem) / var(--u)));line-height:1.12;letter-spacing:.01em;text-wrap:nowrap;white-space:nowrap}
.hero .lead{font-size:1.1875rem;max-width:34em;color:var(--ink);opacity:.9}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.5rem}
.button{display:inline-flex;align-items:center;min-height:3.25rem;padding:0 1.625rem;background:var(--glow);color:var(--on-glow);font-weight:700;text-decoration:none;letter-spacing:.06em;border:1.5px solid var(--glow)}
.button.ghost{background:transparent;color:var(--ink);border-color:color-mix(in srgb,var(--ink) 55%,transparent)}
.button:hover{filter:brightness(1.1)}

.head{display:grid;gap:.5rem;align-content:start}
.head h2,.story h2{font-size:clamp(2rem,4.2vw,3.25rem);line-height:1.2}
.head .lead{color:var(--muted);max-width:30em}

.features{padding:4.5rem 0 5rem;border-bottom:1px solid var(--line)}
.features .head{margin-bottom:2.5rem}
.features .head h2{font-size:1rem;font-family:var(--sys);font-weight:700;letter-spacing:.3em;color:var(--glow)}
.strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.strip.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.strip.count-1{grid-template-columns:minmax(0,1fr)}
.strip li{padding:.25rem 2.25rem;border-left:1px solid var(--line);display:grid;gap:.75rem;align-content:start}
.strip li:first-child{padding-left:0;border-left:0}
.strip h3{font-size:clamp(1.5rem,2.6vw,2.125rem);line-height:1.25}
.strip p{color:var(--muted);max-width:26em}

.items{padding:6rem 0}
.items .wrap{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:3rem 4rem;align-items:start}
.items .head{position:sticky;top:2rem}
.menu{border-top:2px solid var(--ink)}
.menu>li{display:flex;gap:1.5rem;align-items:flex-start;padding:1.625rem 0;border-bottom:1px solid var(--line)}
.menu-main{flex:1;min-width:0;display:grid;gap:.5rem}
.menu-line{display:flex;align-items:baseline;gap:1rem}
.menu h3{font-size:1.625rem;line-height:1.3;letter-spacing:.04em}
.dots{flex:1;min-width:1.5rem;border-bottom:2px dotted var(--line);transform:translateY(-.35em)}
.menu .note{flex:0 1 auto;max-width:55%;color:var(--glow);font-size:.9375rem;letter-spacing:.08em;text-align:right}
.menu .text{color:var(--muted);max-width:34em}
.menu .photo{flex:none;width:7rem;aspect-ratio:1}
.tags li{font-size:.8125rem;letter-spacing:.1em;padding:0 .625rem;border:1px solid var(--glow);color:var(--glow)}

.gallery{padding:0 0 6rem}
.gallery .head{margin-bottom:2rem}
.shots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.375rem}
.shots .photo{aspect-ratio:1;height:100%}
.shots li:first-child{grid-column:span 2;grid-row:span 2}
.shots.count-1{grid-template-columns:minmax(0,1fr)}
.shots.count-1 li:first-child{grid-column:auto;grid-row:auto}
.shots.count-1 .photo{aspect-ratio:21/9}
.shots.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.shots.count-2 li:first-child{grid-column:auto;grid-row:auto}
.shots.count-2 .photo{aspect-ratio:4/3}
.shots.count-3 li:nth-child(n+2){grid-column:span 2}
.shots.count-3 li:nth-child(n+2) .photo{aspect-ratio:2/1}
.shots.count-4 li:last-child{grid-column:span 2}
.shots.count-4 li:last-child .photo{aspect-ratio:2/1}
.shots.count-6 li:last-child{grid-column:span 4}
.shots.count-6 li:last-child .photo{aspect-ratio:4/1}

.story{background:var(--raise);padding:6rem 0}
.story .wrap{display:grid;gap:3rem 4.5rem;align-items:center}
.story.has-photo .wrap{grid-template-columns:minmax(0,5fr) minmax(0,7fr)}
.story .photo{aspect-ratio:4/5}
.duo img{filter:grayscale(1) contrast(1.15) brightness(.95)}
.duo::after{content:"";position:absolute;inset:0;z-index:1;background:var(--glow);mix-blend-mode:multiply}
.story-main{display:grid;gap:1.25rem;justify-items:start}
.story h2{font-size:1rem;font-family:var(--sys);font-weight:700;letter-spacing:.3em;color:var(--glow)}
.quote{font-family:var(--disp);font-weight:900;font-size:clamp(2.25rem,5vw,4rem);line-height:1.2;letter-spacing:.02em}
.prose{display:grid;gap:1.125em;max-width:33em;font-size:1.0625rem;color:var(--muted);line-height:2}
.story:not(.has-photo) .story-main{max-width:48rem}

.contact{background:var(--paper);color:var(--on-paper);padding:6rem 0}
.contact .wrap{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:3rem 4.5rem;align-items:start}
.contact-head{display:grid;gap:1rem;justify-items:start}
.contact h2{font-size:clamp(2.25rem,5vw,3.75rem);line-height:1.15}
.contact .lead{color:var(--paper-muted)}
.contact .button{background:var(--on-paper);color:var(--paper);border-color:var(--on-paper)}
.info{border-top:2px solid var(--on-paper)}
.info div{display:grid;grid-template-columns:7.5rem minmax(0,1fr);gap:1rem;padding:1.125rem 0;border-bottom:1px solid var(--paper-line)}
.info dt{font-size:.875rem;font-weight:700;letter-spacing:.16em;color:var(--paper-muted);padding-top:.25rem}
.info dd{font-family:var(--disp);font-weight:500;font-size:1.25rem;line-height:1.6}
.info a{text-underline-offset:.25em;text-decoration-thickness:2px}

.bottom{padding:2.5rem 0 3rem;border-top:1px solid var(--line)}
.bottom .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 2rem}
.foot-brand{font-family:var(--disp);font-weight:900;font-size:1.25rem;letter-spacing:.08em;min-width:0}
.bottom nav{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;font-size:.875rem}
.bottom nav a{text-decoration:none;color:var(--muted);display:inline-flex;align-items:center;min-height:2.75rem}
.credit{flex-basis:100%;color:var(--muted)}

@media (max-width:56rem){
.items .wrap,.contact .wrap,.story.has-photo .wrap{grid-template-columns:minmax(0,1fr)}
.items .head{position:static}
.story .photo{aspect-ratio:16/10}
.shots{grid-template-columns:repeat(2,minmax(0,1fr))}
.shots li:nth-child(n){grid-column:auto;grid-row:auto}
.shots li:nth-child(n) .photo{aspect-ratio:1}
.shots li:first-child,.shots.count-3 li:first-child{grid-column:span 2}
.shots li:first-child .photo{aspect-ratio:3/2}
.shots.count-4 li:last-child,.shots.count-6 li:last-child{grid-column:span 2}
.shots.count-4 li:last-child .photo,.shots.count-6 li:last-child .photo{aspect-ratio:2/1}
.shots.count-2 li:first-child{grid-column:auto}
.shots.count-2 li .photo{aspect-ratio:4/5}
}
@media (max-width:40rem){
.top .wrap{min-height:4rem}
.top nav a:not(.key){display:none}
.hero{min-height:36rem;padding:7rem 0 2.75rem}
.hero h1{font-size:min(4.25rem,calc((100vw - 2.5rem) / var(--u)));line-height:1.16}
.hero .lead{font-size:1.0625rem}
.hero>.photo .stock-tag{top:4.5rem;right:1.25rem}
.lamp{width:30rem;height:30rem;right:-12rem;top:-10rem}
.features{padding:3rem 0 2rem}
.strip,.strip.count-2{grid-template-columns:minmax(0,1fr)}
.strip li,.strip li:first-child{padding:1.375rem 0;border-left:0;border-top:1px solid var(--line)}
.items,.story,.contact{padding:4rem 0}
.gallery{padding:0 0 4rem}
.menu-line{flex-wrap:wrap;gap:.125rem 1rem}
.menu h3{font-size:1.4375rem}
.menu .note{max-width:100%;text-align:left}
.dots{display:none}
.menu .photo{width:5.5rem}
.info div{grid-template-columns:6rem minmax(0,1fr)}
.info dd{font-size:1.125rem}
.button{flex:1 1 auto;justify-content:center}
}
`;
