import { action, credit, e, eyebrow, galleryShots, heroShot, info, itemShot, jumps, nav, paragraphs, spans, storyShot, tags, widest } from "./parts.js";

// 晨光（服務業）：淺色、留白多、字細。第一個畫面一半是貼齊螢幕邊的照片（只有一個角是圓的），
// 服務項目是一列一列的大字，特色收在一塊淡色的便條裡。大膽的地方是「那一個圓角」與大量留白，沒有任何粗體。
export const ORDER = ["items", "story", "features", "gallery", "contact"];

export function render(ctx) {
  const { content, has } = ctx;
  const { hero, features, items, story } = content;
  const shot = heroShot(ctx, { width: 1200, height: 1400 });
  const shots = galleryShots(ctx, { width: 900, height: 1100 });
  const storyPhoto = storyShot(ctx, { width: 900, height: 1100 });
  const links = jumps(ctx, "more");
  // 沒有照片時，那半邊放服務項目的名稱（和下面的清單是同一份，所以不念兩次）。
  const side = shot || (has.items ? `<div class="hero-list" aria-hidden="true">${items.list.map((item) => `<span>${e(item.name)}</span>`).join("")}</div>` : "");

  return {
    header: `<header class="top">
<div class="wrap">
<a class="brand" href="#top">${e(content.name)}</a>
${nav(ctx)}
</div>
</header>`,

    hero: `<section class="hero${side ? " split" : ""}" id="top">
${side}
<div class="hero-text">
${eyebrow(hero.eyebrow)}
<h1 class="u-${widest(hero.headline)}">${spans(hero.headline)}</h1>
${hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : ""}
${links ? `<p class="links">${links}</p>` : ""}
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
<ol class="rows">${items.list
          .map((item) => {
            const photo = itemShot(ctx, item, { width: 720, height: 540 });
            return `<li${photo ? ' class="has-photo"' : ""}>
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
</section>`
      : "",

    story: has.story
      ? `<section class="story${storyPhoto ? " has-photo" : ""}" aria-labelledby="story">
<div class="story-main">
${eyebrow(story.eyebrow, story.title)}
<h2 id="story">${e(story.title || ctx.words.story)}</h2>
${story.quote.length ? `<p class="quote">${spans(story.quote)}</p>` : ""}
<div class="prose">${paragraphs(story.text)}</div>
</div>
${storyPhoto}
</section>`
      : "",

    features: has.features
      ? `<section class="features" aria-labelledby="features">
<div class="wrap">
<div class="memo">
<div class="head">
${eyebrow(features.eyebrow, features.title)}
<h2 id="features">${e(features.title || ctx.words.features)}</h2>
${features.lead ? `<p class="lead">${e(features.lead)}</p>` : ""}
</div>
<ol class="notes">${features.list.map((row) => `<li><h3>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>
</div>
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

    contact: has.contact
      ? `<section class="contact" aria-labelledby="contact">
<div class="wrap">
<div class="contact-head">
<h2 id="contact">${e(content.contact.title || "聯絡資訊")}</h2>
${content.contact.text ? `<p class="lead">${e(content.contact.text)}</p>` : ""}
${action(content) ? `<p class="act">${action(content)}</p>` : ""}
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
.p-sage{--bg:#f6f5ef;--tint:#dfe5d6;--ink:#2c372d;--muted:#5f6b5f;--line:#cfd5c6;--accent:#4f6a4c}
.p-mist{--bg:#f3f5f7;--tint:#d8e3ea;--ink:#22303a;--muted:#586874;--line:#c8d3da;--accent:#3c6582}
.p-lilac{--bg:#f6f3f7;--tint:#e3d9ea;--ink:#32263a;--muted:#675a70;--line:#d6cbdc;--accent:#765490}
${Array.from({ length: 16 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.site{--disp:"Chocolate Classical Sans","PingFang TC","Noto Sans TC","Microsoft JhengHei",var(--sys);--ring:var(--accent);--r:clamp(6rem,14vw,13rem);font-family:var(--disp);background:var(--bg);color:var(--ink);line-height:2;letter-spacing:.03em}
.site :is(h1,h2,h3){font-weight:400;line-height:1.4}
.wrap{max-width:70rem}
.eyebrow{display:flex;align-items:center;gap:.875rem;font-size:.875rem;letter-spacing:.32em;color:var(--accent)}
.eyebrow::before{content:"";flex:none;width:2rem;height:1px;background:currentColor}

.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.5rem;min-height:5rem}
.brand{font-size:1.125rem;letter-spacing:.24em;text-decoration:none;min-width:0;line-height:1.35}
.top nav{flex:none;display:flex;gap:2.25rem;font-size:.9375rem;letter-spacing:.14em}
.top nav a{text-decoration:none;color:var(--muted);padding:.5rem 0;white-space:nowrap}
.top nav a:hover,.top nav a.key{color:var(--ink)}
.top nav a.key{border-bottom:1px solid var(--accent)}

.hero{display:grid;grid-template-columns:minmax(0,1fr);max-width:70rem;margin:0 auto;padding:5rem 1.5rem 6rem}
.hero.split{grid-template-columns:minmax(0,1fr) minmax(0,1fr);max-width:none;padding:0;align-items:center}
.hero>.photo,.hero-list{min-height:40rem;height:100%;border-radius:0 var(--r) 0 0;background:var(--tint)}
.hero-list{display:flex;flex-direction:column;justify-content:flex-end;gap:.25rem;padding:4rem clamp(1.5rem,5vw,5rem);font-size:clamp(1.75rem,3.4vw,3rem);line-height:1.5;color:var(--accent)}
.hero-list span{overflow-wrap:anywhere}
.hero-text{display:grid;gap:1.75rem;justify-items:start;min-width:0}
.hero.split .hero-text{padding:4rem clamp(1.5rem,6vw,6rem);max-width:42rem}
.hero h1{font-size:min(4.25rem,calc((min(50vw,42rem) - 2 * clamp(1.5rem,6vw,6rem)) / var(--u) / 1.09));letter-spacing:.08em;line-height:1.45;text-wrap:nowrap;white-space:nowrap}
.hero:not(.split) h1{font-size:min(5.5rem,calc((min(100vw,70rem) - 3rem) / var(--u) / 1.08))}
.hero .lead{font-size:1.125rem;color:var(--muted);max-width:28em}
.links{display:flex;flex-wrap:wrap;gap:.5rem 2.25rem}
.more{display:inline-flex;align-items:center;min-height:2.75rem;text-decoration:none;letter-spacing:.16em;border-bottom:1px solid var(--accent);color:var(--accent)}
.more.ghost{color:var(--muted);border-bottom-color:var(--line)}
.more:hover{color:var(--ink);border-bottom-color:var(--ink)}

.head{display:grid;gap:.75rem;max-width:36rem;margin-bottom:3rem}
.head h2,.story h2,.contact h2{font-size:clamp(1.875rem,3.4vw,2.625rem);letter-spacing:.1em}
.head .lead{color:var(--muted)}

.items{padding:7rem 0 6rem}
.rows{border-top:1px solid var(--ink)}
.rows>li{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:1rem 3rem;align-items:start;padding:2.25rem 0;border-bottom:1px solid var(--line)}
.rows>li.has-photo{grid-template-columns:minmax(0,5fr) minmax(0,4fr) minmax(0,3fr)}
.rows h3{font-size:clamp(1.5rem,2.8vw,2.125rem);letter-spacing:.1em}
.row-text{display:grid;gap:.5rem;padding-top:.5rem}
.row-text .note{font-size:.875rem;letter-spacing:.2em;color:var(--accent)}
.row-text .text{color:var(--muted);max-width:32em}
.rows .photo{aspect-ratio:4/3;border-radius:0 3rem 0 0}
.tags li{font-size:.8125rem;letter-spacing:.14em;padding:0 .875rem;border:1px solid var(--line);border-radius:999px;color:var(--accent)}

.story{display:grid;grid-template-columns:minmax(0,1fr);max-width:70rem;margin:0 auto;padding:1rem 1.5rem 6rem}
.story.has-photo{grid-template-columns:minmax(0,1fr) minmax(0,1fr);max-width:none;padding:0 0 6rem;align-items:center}
.story-main{display:grid;gap:1.5rem;justify-items:start;min-width:0}
.story.has-photo .story-main{justify-self:end;width:100%;max-width:35rem;padding:3rem clamp(1.5rem,6vw,5rem) 3rem 1.5rem}
.story h2{font-size:.875rem;letter-spacing:.32em;color:var(--accent)}
.quote{font-size:clamp(2rem,4vw,3.25rem);line-height:1.55;letter-spacing:.1em}
.prose{display:grid;gap:1.25em;max-width:31em;font-size:1.0625rem;line-height:2.2;color:var(--muted)}
.story>.photo{min-height:34rem;height:100%;border-radius:var(--r) 0 0 0;background:var(--tint)}

.features{padding:0 0 6rem}
.memo{background:var(--tint);border-radius:0 0 var(--r) 0;padding:clamp(2.5rem,6vw,5rem);display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:2.5rem 4rem;align-items:start}
.memo .head{margin:0}
.notes{display:grid;gap:0}
.notes>li{display:grid;gap:.25rem;padding:1.5rem 0;border-top:1px solid color-mix(in srgb,var(--ink) 22%,transparent)}
.notes>li:first-child{border-top:0;padding-top:0}
.notes h3{font-size:1.375rem;letter-spacing:.1em}
.notes p{color:var(--muted);max-width:32em}

.gallery{padding:0 0 6rem}
.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5rem}
.shots .photo{aspect-ratio:4/5;background:var(--tint)}
.shots li:nth-child(3n+1) .photo{border-radius:0 5rem 0 0}
.shots li:nth-child(3n+3) .photo{border-radius:0 0 0 5rem}
.shots.count-1{grid-template-columns:minmax(0,1fr)}
.shots.count-1 .photo{aspect-ratio:16/9}
.shots.count-2,.shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.shots.count-2 .photo,.shots.count-4 .photo{aspect-ratio:4/3}

.contact{padding:1rem 0 7rem}
.contact .wrap{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:3rem 4rem;align-items:start;border-top:1px solid var(--ink);padding-top:4rem}
.contact-head{display:grid;gap:1.25rem;justify-items:start}
.contact .lead{color:var(--muted)}
.button{display:inline-flex;align-items:center;min-height:3.25rem;padding:0 2rem;border-radius:999px;background:var(--accent);color:var(--bg);text-decoration:none;letter-spacing:.16em}
.button:hover{background:var(--ink)}
.info div{display:grid;grid-template-columns:8rem minmax(0,1fr);gap:1rem;padding:1.125rem 0;border-bottom:1px solid var(--line)}
.info div:first-child{padding-top:0}
.info dt{font-size:.875rem;letter-spacing:.24em;color:var(--accent);padding-top:.25rem}
.info dd{font-size:1.1875rem;line-height:1.7}
.info a{text-underline-offset:.35em;text-decoration-thickness:1px}

.bottom{padding:2.5rem 0 3rem;border-top:1px solid var(--line)}
.bottom .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 2rem}
.foot-brand{letter-spacing:.24em;min-width:0}
.bottom nav{display:flex;flex-wrap:wrap;gap:.25rem 1.75rem;font-size:.875rem;letter-spacing:.12em}
.bottom nav a{text-decoration:none;color:var(--muted);display:inline-flex;align-items:center;min-height:2.75rem}
.credit{flex-basis:100%;color:var(--muted);font-family:var(--sys);letter-spacing:0}

@media (max-width:56rem){
.rows>li,.rows>li.has-photo{grid-template-columns:minmax(0,1fr);gap:.25rem}
.rows .photo{max-width:24rem;margin-top:1rem}
.memo,.contact .wrap{grid-template-columns:minmax(0,1fr)}
.shots{grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
}
@media (max-width:46rem){
.top .wrap{min-height:4.25rem}
.top nav a:not(.key){display:none}
.hero,.hero.split{grid-template-columns:minmax(0,1fr);padding:0}
.hero>.photo{min-height:0;height:auto;aspect-ratio:5/4;border-radius:0 6rem 0 0;margin-right:1.25rem;width:auto}
.hero-list{min-height:0;height:auto;margin-right:1.25rem;padding:2.5rem 1.25rem 2rem;border-radius:0 6rem 0 0;font-size:1.75rem}
.hero-text,.hero.split .hero-text{padding:2.5rem 1.25rem 3.5rem;gap:1.25rem;grid-row:1}
.hero.split .hero-text{padding-bottom:2.25rem}
.hero h1,.hero:not(.split) h1{font-size:min(3rem,calc((100vw - 2.5rem) / var(--u) / 1.09))}
.hero:not(.split){padding:1rem 0 1rem}
.items{padding:4.5rem 0 4rem}
.rows>li{padding:1.625rem 0}
.story,.story.has-photo{grid-template-columns:minmax(0,1fr);padding:0 0 4rem}
.story-main,.story.has-photo .story-main{max-width:none;padding:0 1.25rem 2.5rem}
.story>.photo{min-height:0;height:auto;aspect-ratio:5/4;border-radius:6rem 0 0 0;margin-left:1.25rem;width:auto}
.features,.gallery{padding:0 0 4rem}
.features .wrap{padding-left:0}
.memo{border-radius:0 0 6rem 0;padding:2.5rem 1.25rem 3rem}
.contact{padding:0 0 4.5rem}
.contact .wrap{padding-top:3rem}
.info div{grid-template-columns:6.5rem minmax(0,1fr)}
.button{width:100%;justify-content:center}
.act{width:100%}
}
`;
