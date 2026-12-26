import { action, credit, e, eyebrow, galleryShots, heroShot, info, itemShot, jumps, nav, paragraphs, spans, storyShot, tags, widest } from "./parts.js";

// 展牆（個人作品）：一面深色的牆。字是楷體，作品裱了框、留白邊掛在牆上，
// 名字與介紹寫在一張展覽說明牌上，接案項目也是一張一張的說明牌。大膽的地方是「整頁是一面牆」；版面本身很鬆。
export const ORDER = ["gallery", "items", "story", "features", "contact"];

export function render(ctx) {
  const { content, has } = ctx;
  const { hero, features, items, story } = content;
  const shot = heroShot(ctx, { width: 800, height: 1000 });
  const shots = galleryShots(ctx, { width: 1000, height: 1000 });
  const storyPhoto = storyShot(ctx, { width: 800, height: 1000 });
  const jump = jumps(ctx, "more");
  const frame = (photo, extra = "") => `<div class="frame${extra}">${photo}</div>`;

  return {
    header: `<header class="top">
<div class="wrap">
<a class="brand" href="#top">${e(content.name)}</a>
${nav(ctx)}
</div>
</header>`,

    hero: `<section class="hero${shot ? " has-photo" : ""}" id="top">
<div class="wrap">
<div class="hero-text">
${hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : ""}
<h1 class="u-${widest(hero.headline)}">${spans(hero.headline)}</h1>
${jump ? `<p class="links">${jump}</p>` : ""}
</div>
<div class="hero-side">
${shot ? frame(shot) : ""}
<div class="plate">
<p class="plate-name">${e(content.name)}</p>
${hero.eyebrow && !content.tagline.includes(hero.eyebrow) ? `<p class="plate-role">${e(hero.eyebrow)}</p>` : ""}
${content.tagline ? `<p class="plate-note">${e(content.tagline)}</p>` : ""}
</div>
</div>
</div>
</section>`,

    gallery: has.gallery
      ? `<section class="gallery" aria-labelledby="gallery">
<div class="wrap">
<h2 id="gallery" class="rail">${ctx.galleryTitle}</h2>
<ul class="hang count-${shots.length}">${shots.map((item) => `<li>${frame(item)}</li>`).join("")}</ul>
</div>
</section>`
      : "",

    items: has.items
      ? `<section class="items" aria-labelledby="items">
<div class="wrap">
<div class="head">
${eyebrow(items.eyebrow, items.title)}
<h2 id="items">${e(items.title || ctx.words.items)}</h2>
${items.lead ? `<p class="lead">${e(items.lead)}</p>` : ""}
</div>
<ol class="plates count-${items.list.length}">${items.list
          .map((item) => {
            const photo = itemShot(ctx, item, { width: 800, height: 800 });
            return `<li>
${photo ? frame(photo, " small") : ""}
<div class="plate">
<h3 class="plate-name">${e(item.name)}</h3>
${item.note ? `<p class="plate-role">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>
</li>`;
          })
          .join("")}</ol>
</div>
</section>`
      : "",

    story: has.story
      ? `<section class="story${storyPhoto ? " has-photo" : ""}" aria-labelledby="story">
<div class="wrap">
<div class="story-main">
${eyebrow(story.eyebrow, story.title)}
<h2 id="story">${e(story.title || ctx.words.story)}</h2>
<div class="prose">${paragraphs(story.text)}</div>
</div>
${storyPhoto ? frame(storyPhoto) : ""}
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
<ol class="notes count-${features.list.length}">${features.list.map((row) => `<li><h3>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>
</div>
</section>`
      : "",

    contact: has.contact
      ? `<section class="contact" aria-labelledby="contact">
<div class="wrap">
<div class="plate big">
<div class="contact-head">
<h2 id="contact">${e(content.contact.title || "聯絡資訊")}</h2>
${content.contact.text ? `<p class="lead">${e(content.contact.text)}</p>` : ""}
${action(content) ? `<p class="act">${action(content)}</p>` : ""}
</div>
${info(content)}
</div>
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
.p-midnight{--bg:#131a2a;--wall:#182135;--ink:#efe7d6;--muted:#a9adb9;--line:#2f3a54;--accent:#e0b04a;--card:#f4efe3;--on-card:#1b1d24;--card-muted:#5c5a55;--card-line:#d8d0be;--wood:#0a0d15}
.p-moss{--bg:#1a231e;--wall:#202b25;--ink:#ece8d9;--muted:#a8b0a4;--line:#35443b;--accent:#e3a27c;--card:#f3efe2;--on-card:#1c211d;--card-muted:#5a5d55;--card-line:#d6d2c0;--wood:#0d120f}
.p-bordeaux{--bg:#2a1418;--wall:#33191e;--ink:#f3e7dc;--muted:#bfa8a4;--line:#50292f;--accent:#e7c27a;--card:#f5eee2;--on-card:#27171a;--card-muted:#65534f;--card-line:#dccfbd;--wood:#150a0c}
${Array.from({ length: 16 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.site{--disp:"LXGW WenKai TC","BiauKai","DFKai-SB","Kaiti TC",serif;--ring:var(--accent);font-family:var(--disp);background:var(--bg);color:var(--ink);line-height:1.9;font-size:1.0625rem}
.site :is(h1,h2,h3){font-weight:700;line-height:1.3}
.wrap{max-width:70rem}
.eyebrow{font-size:.9375rem;letter-spacing:.24em;color:var(--accent)}

.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.5rem;min-height:5rem;border-bottom:1px solid var(--line)}
.brand{font-weight:700;font-size:1.3125rem;letter-spacing:.14em;text-decoration:none;min-width:0;line-height:1.35}
.top nav{flex:none;display:flex;gap:2rem;letter-spacing:.1em}
.top nav a{text-decoration:none;color:var(--muted);padding:.5rem 0;white-space:nowrap}
.top nav a:hover{color:var(--ink)}
.top nav a.key{color:var(--accent)}

.hero{position:relative;padding:6rem 0 6.5rem;background:radial-gradient(60rem 34rem at 28% 42%,var(--wall),transparent 70%)}
.hero .wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,19rem);gap:3rem 4rem;align-items:end}
.hero-text{display:grid;gap:1.75rem;justify-items:start;min-width:0}
.hero .lead{font-size:1.375rem;color:var(--accent);letter-spacing:.08em}
.hero h1{font-size:min(6.5rem,calc((min(100vw,70rem) - 26rem) / var(--u)));line-height:1.28;letter-spacing:.04em;text-wrap:nowrap;white-space:nowrap}
.links{display:flex;flex-wrap:wrap;gap:.5rem 2.25rem;margin-top:.5rem}
.more{display:inline-flex;align-items:center;min-height:2.75rem;text-decoration:none;letter-spacing:.14em;border-bottom:1px solid var(--accent);color:var(--accent)}
.more.ghost{color:var(--muted);border-bottom-color:var(--line)}
.more:hover{color:var(--ink);border-bottom-color:var(--ink)}
.hero-side{display:grid;gap:1.5rem;justify-items:start}

.plate{background:var(--card);color:var(--on-card);padding:1.25rem 1.5rem 1.375rem;box-shadow:0 1px 0 rgba(255,255,255,.5) inset,0 .75rem 1.5rem -.75rem rgba(0,0,0,.6);display:grid;gap:.25rem;min-width:0;line-height:1.7}
.plate-name{font-weight:700;font-size:1.375rem;letter-spacing:.08em}
.plate-role{font-size:.9375rem;letter-spacing:.12em;color:var(--card-muted);padding-bottom:.5rem;border-bottom:1px solid var(--card-line);margin-bottom:.375rem}
.plate-note,.plate .text{font-size:1rem;color:var(--card-muted)}
.hero .plate{width:100%}

.frame{background:var(--card);padding:clamp(.875rem,2vw,1.75rem);border:.4375rem solid var(--wood);box-shadow:0 1.75rem 2.5rem -1.25rem rgba(0,0,0,.75),0 0 0 1px rgba(255,255,255,.06);width:100%}
.frame .photo{aspect-ratio:4/5;background:var(--card)}
.frame .photo img{object-fit:contain}
.frame.small{padding:.75rem;border-width:.3125rem}
.frame.small .photo{aspect-ratio:1}

.rail{font-size:1rem;font-weight:400;letter-spacing:.3em;color:var(--accent);display:flex;align-items:center;gap:1.25rem;margin-bottom:3.5rem}
.rail::after{content:"";flex:1;height:1px;background:var(--line)}
.gallery{padding:1rem 0 6rem}
.hang{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3.5rem 4rem}
.hang li{width:21rem;max-width:100%}
.hang li:nth-child(3n+2){width:17rem}
.hang li:nth-child(3n+2) .photo{aspect-ratio:1}
.hang li:nth-child(3n+3){width:24rem}
.hang li:nth-child(3n+3) .photo{aspect-ratio:5/4}
.hang.count-1 li{width:34rem}
.hang.count-1 .photo{aspect-ratio:4/3}

.head{display:grid;gap:.5rem;margin-bottom:3rem;max-width:38rem}
.head h2,.contact h2{font-size:clamp(1.875rem,3.6vw,2.75rem);letter-spacing:.06em}
.head .lead{color:var(--muted)}
.items{padding:1rem 0 6rem}
.plates{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3rem 2rem;align-items:end}
.plates.count-1{grid-template-columns:minmax(0,26rem)}
.plates.count-2,.plates.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.plates>li{display:grid;gap:1.25rem;align-content:end}
.plates .frame{justify-self:center;max-width:16rem}
.tags{margin-top:.5rem}
.tags li{font-size:.875rem;letter-spacing:.08em;padding:0 .625rem;border:1px solid var(--card-line);color:var(--on-card)}

.story{padding:5rem 0 6rem;background:radial-gradient(50rem 26rem at 30% 50%,var(--wall),transparent 70%)}
.story .wrap{display:grid;gap:3rem 5rem;align-items:center}
.story.has-photo .wrap{grid-template-columns:minmax(0,1fr) minmax(0,19rem)}
.story-main{display:grid;gap:1.25rem;justify-items:start}
.story h2{font-size:1rem;font-weight:400;letter-spacing:.3em;color:var(--accent)}
.prose{display:grid;gap:1em;font-size:clamp(1.375rem,2.4vw,1.875rem);line-height:1.85;max-width:24em;letter-spacing:.03em}

.features{padding:1rem 0 6rem}
.notes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2rem 3rem}
.notes.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.notes.count-1{grid-template-columns:minmax(0,1fr)}
.notes>li{border-top:1px solid var(--line);padding-top:1.25rem;display:grid;gap:.375rem;align-content:start}
.notes h3{font-size:1.4375rem;color:var(--accent);letter-spacing:.06em}
.notes p{color:var(--muted);max-width:28em}

.contact{padding:0 0 6rem}
.plate.big{grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:2.5rem 4rem;padding:clamp(1.75rem,5vw,4rem);align-items:start}
.contact-head{display:grid;gap:1rem;justify-items:start}
.contact .lead{color:var(--card-muted)}
.button{display:inline-flex;align-items:center;min-height:3.25rem;padding:0 1.75rem;background:var(--bg);color:var(--ink);text-decoration:none;letter-spacing:.14em}
.button:hover{background:var(--wood)}
.info{border-top:1px solid var(--on-card)}
.info div{display:grid;grid-template-columns:7.5rem minmax(0,1fr);gap:1rem;padding:.875rem 0;border-bottom:1px solid var(--card-line)}
.info dt{letter-spacing:.16em;color:var(--card-muted);font-size:.9375rem;padding-top:.125rem}
.info dd{font-size:1.25rem;font-weight:700;line-height:1.6}
.info a{text-underline-offset:.3em;text-decoration-thickness:1px}

.bottom{padding:2.5rem 0 3rem;border-top:1px solid var(--line)}
.bottom .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 2rem}
.foot-brand{font-weight:700;letter-spacing:.14em;min-width:0}
.bottom nav{display:flex;flex-wrap:wrap;gap:.25rem 1.75rem;font-size:.9375rem}
.bottom nav a{text-decoration:none;color:var(--muted);display:inline-flex;align-items:center;min-height:2.75rem}
.credit{flex-basis:100%;color:var(--muted);font-family:var(--sys)}

@media (max-width:56rem){
.hero .wrap,.story.has-photo .wrap,.plate.big{grid-template-columns:minmax(0,1fr)}
.hero h1{font-size:min(6rem,calc((100vw - 3rem) / var(--u)))}
.hero-side{grid-template-columns:minmax(0,14rem) minmax(0,1fr);align-items:end}
.hero-side>:only-child{grid-column:1/-1;max-width:24rem}
.story .frame{max-width:18rem}
.plates,.plates.count-2,.plates.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.notes{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:40rem){
.top .wrap{min-height:4.25rem}
.top nav a:not(.key){display:none}
.hero{padding:3.5rem 0 4rem}
.hero .lead{font-size:1.1875rem}
.hero h1{font-size:min(3.75rem,calc((100vw - 2.5rem) / var(--u)))}
.hero-side{grid-template-columns:minmax(0,1fr)}
.hero-side .frame{max-width:15rem}
.gallery,.items,.features{padding:.5rem 0 4rem}
.rail{margin-bottom:2.5rem}
.hang{gap:2.5rem}
.hang li:nth-child(n){width:100%}
.hang li:nth-child(2n){width:78%;margin-left:auto}
.plates,.plates.count-2,.plates.count-4{grid-template-columns:minmax(0,1fr);gap:2rem}
.story{padding:3rem 0 4rem}
.contact{padding:0 0 4rem}
.info div{grid-template-columns:6rem minmax(0,1fr)}
.button{width:100%;justify-content:center}
.act{width:100%}
}
`;
