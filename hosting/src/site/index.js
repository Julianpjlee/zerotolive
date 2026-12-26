import { action, credit, e, eyebrow, galleryShots, heroShot, info, itemShot, jumps, nav, paragraphs, spans, storyShot, tags, units, widest } from "./parts.js";

// 目錄（個人作品）：名字放到整個畫面那麼寬，底下每一區都是「左邊一個小標、右邊內容」的目錄，用粗線隔開。
// 沒有圖案、沒有圓角，只有黑白和一個顏色。大膽的地方是那個名字；其餘照同一條格線排。
export const ORDER = ["gallery", "items", "story", "features", "contact"];

export function render(ctx) {
  const { content, has, links } = ctx;
  const { hero, features, items, story } = content;
  const shot = heroShot(ctx, { width: 800, height: 1000 });
  const shots = galleryShots(ctx, { width: 1200, height: 900 });
  const storyPhoto = storyShot(ctx, { width: 800, height: 1000 });
  const word = (id) => links.find(([key]) => key === id)?.[1] ?? "";
  const row = (id, body, extra = "") => `<section class="${id} entry${extra}" aria-labelledby="${id}">
<div class="wrap">
<p class="label" aria-hidden="true">${word(id)}</p>
<div class="entry-body">
${body}
</div>
</div>
</section>`;
  const jump = jumps(ctx);

  return {
    header: `<header class="top">
<div class="wrap">
<a class="brand" href="#top">${e(content.tagline || content.name)}</a>
${nav(ctx)}
</div>
</header>`,

    hero: `<section class="hero${shot ? " has-photo" : ""}" id="top">
<div class="wrap">
<p class="mega n-${Math.min(24, units(content.name))}">${e(content.name)}</p>
<div class="hero-row">
${eyebrow(hero.eyebrow, content.tagline)}
<div class="hero-text">
<h1 class="u-${widest(hero.headline)}">${spans(hero.headline)}</h1>
${hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : ""}
${jump ? `<p class="buttons">${jump}</p>` : ""}
</div>
${shot}
</div>
</div>
</section>`,

    gallery: has.gallery ? row("gallery", `<h2 id="gallery" class="quiet">${ctx.galleryTitle}</h2>\n<ul class="shots count-${shots.length}">${shots.map((item) => `<li>${item}</li>`).join("")}</ul>`) : "",

    items: has.items
      ? row(
          "items",
          `${eyebrow(items.eyebrow, `${items.title}${word("items")}`)}
<h2 id="items">${e(items.title || word("items"))}</h2>
${items.lead ? `<p class="lead">${e(items.lead)}</p>` : ""}
<ol class="list">${items.list
            .map((item) => {
              const photo = itemShot(ctx, item, { width: 800, height: 600 });
              return `<li${photo ? ' class="has-photo"' : ""}>
<h3>${e(item.name)}</h3>
${
  item.note || item.text || item.tags.length
    ? `<div class="list-text">
${item.note ? `<p class="note">${e(item.note)}</p>` : ""}
${item.text ? `<p class="text">${e(item.text)}</p>` : ""}
${tags(item.tags)}
</div>`
    : ""
}
${photo}
</li>`;
            })
            .join("")}</ol>`,
        )
      : "",

    story: has.story
      ? row(
          "story",
          `${eyebrow(story.eyebrow, `${story.title}${word("story")}`)}
<h2 id="story"${story.title && story.title !== word("story") ? "" : ' class="quiet"'}>${e(story.title || word("story"))}</h2>
<div class="prose">${paragraphs(story.text)}</div>
${storyPhoto}`,
          storyPhoto ? " has-photo" : "",
        )
      : "",

    features: has.features
      ? row(
          "features",
          `${eyebrow(features.eyebrow, `${features.title}${word("features")}`)}
<h2 id="features">${e(features.title || word("features"))}</h2>
${features.lead ? `<p class="lead">${e(features.lead)}</p>` : ""}
<ol class="cols count-${features.list.length}">${features.list.map((item) => `<li><h3>${e(item.title)}</h3><p>${e(item.text)}</p></li>`).join("")}</ol>`,
        )
      : "",

    contact: has.contact
      ? row(
          "contact",
          `<h2 id="contact">${e(content.contact.title || "聯絡資訊")}</h2>
${content.contact.text ? `<p class="lead">${e(content.contact.text)}</p>` : ""}
${info(content)}
${action(content) ? `<p class="buttons">${action(content)}</p>` : ""}`,
        )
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
.p-klein{--bg:#ffffff;--ink:#0a0a0a;--muted:#55565c;--line:#0a0a0a;--soft:#e4e4e7;--mat:#f1f1f3;--accent:#1437ff;--on-accent:#ffffff}
.p-vermilion{--bg:#f7f5f0;--ink:#121110;--muted:#5d5952;--line:#121110;--soft:#ddd9cf;--mat:#ebe8e0;--accent:#e8371d;--on-accent:#fffaf3}
.p-noir{--bg:#0c0c0c;--ink:#f4f3ef;--muted:#a9a8a2;--line:#f4f3ef;--soft:#33322f;--mat:#1a1a19;--accent:#ff5a36;--on-accent:#0c0c0c}
${Array.from({ length: 24 }, (_, i) => `.n-${i + 1}{--n:${i + 1}}`).join("")}
${Array.from({ length: 16 }, (_, i) => `.u-${i + 1}{--u:${i + 1}}`).join("")}
.site{--disp:"Noto Sans TC","PingFang TC","Microsoft JhengHei",var(--sys);--ring:var(--accent);--gut:11rem;font-family:var(--disp);background:var(--bg);color:var(--ink);line-height:1.8}
.site :is(h1,h2,h3){font-weight:900;line-height:1.15;letter-spacing:-.01em}
.wrap{max-width:none;padding:0 clamp(1.25rem,3vw,2.5rem)}
.label,.eyebrow{font-size:.875rem;font-weight:900;letter-spacing:.08em}
.eyebrow{color:var(--accent)}

.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.5rem;min-height:4rem}
.brand{font-size:.875rem;font-weight:900;letter-spacing:.04em;text-decoration:none;min-width:0;line-height:1.35}
.top nav{flex:none;display:flex;gap:1.75rem;font-size:.875rem;font-weight:900}
.top nav a{text-decoration:none;padding:.625rem 0;white-space:nowrap}
.top nav a:hover{color:var(--accent)}
.top nav a.key{color:var(--accent)}

.mega{font-weight:900;font-size:min(24rem,calc((100vw - 2 * clamp(1.25rem,3vw,2.5rem)) / var(--n) * .985));line-height:1;letter-spacing:-.03em;white-space:nowrap;margin:.04em 0 .12em -.04em;overflow-wrap:normal}
.hero-row{display:grid;grid-template-columns:var(--gut) minmax(0,1fr);gap:1.5rem 0;border-top:.375rem solid var(--line);padding:2rem 0 5rem}
.hero.has-photo .hero-row{grid-template-columns:var(--gut) minmax(0,1fr) minmax(0,20rem);column-gap:0}
.hero.has-photo .hero-text{padding-right:3rem}
.hero-row>.eyebrow{grid-column:1;grid-row:1}
.hero-text{grid-column:2;display:grid;gap:1.25rem;justify-items:start;align-content:start;min-width:0}
.hero h1{font-size:min(4.5rem,calc((100vw - var(--gut) - 5rem) / var(--u)));text-wrap:nowrap;white-space:nowrap}
.hero.has-photo h1{font-size:min(4.5rem,calc((100vw - var(--gut) - 27rem) / var(--u)))}
.hero .lead{font-size:1.25rem;max-width:30em;color:var(--muted)}
.hero .photo{aspect-ratio:4/5;background:var(--mat)}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.5rem}
.button{display:inline-flex;align-items:center;min-height:3.25rem;padding:0 1.5rem;background:var(--ink);color:var(--bg);font-weight:900;text-decoration:none;border:2px solid var(--ink)}
.button.ghost{background:transparent;color:var(--ink)}
.button:hover{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}

.entry .wrap{display:grid;grid-template-columns:var(--gut) minmax(0,1fr)}
.entry .wrap::before{content:"";grid-column:1/-1;border-top:.1875rem solid var(--line);margin-bottom:1.5rem}
.entry{padding-bottom:5.5rem}
.entry-body{display:grid;gap:1rem;min-width:0;justify-items:start}
.entry-body>*{min-width:0;max-width:100%}
.entry h2{font-size:clamp(2rem,4.6vw,3.75rem)}
.entry h2.quiet{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.entry-body>.lead{font-size:1.125rem;color:var(--muted);max-width:34em}

.shots{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:.75rem;width:100%}
.shots li{grid-column:span 2}
.shots .photo{aspect-ratio:4/3;background:var(--mat)}
.shots .photo img{object-fit:contain}
.shots li:first-child{grid-column:span 4;grid-row:span 2}
.shots li:first-child .photo{height:100%}
.shots.count-1 li{grid-column:span 6}
.shots.count-1 .photo{aspect-ratio:16/9}
.shots.count-2 li:nth-child(n){grid-column:span 3;grid-row:auto}
.shots.count-4 li:last-child{grid-column:span 6}
.shots.count-4 li:last-child .photo{aspect-ratio:3/1}
.shots.count-5 li:nth-child(n+4){grid-column:span 3}
.shots.count-5 li:nth-child(n+4) .photo{aspect-ratio:16/9}

.list{width:100%;margin-top:1.25rem;border-top:1px solid var(--line)}
.list>li{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:.75rem 3rem;align-items:end;padding:1.5rem 0 1.75rem;border-bottom:1px solid var(--line)}
.list>li.has-photo{grid-template-columns:minmax(0,6fr) minmax(0,4fr) minmax(0,2fr)}
.list h3{font-size:clamp(2.25rem,6.4vw,5.5rem);line-height:1.05;letter-spacing:-.03em}
.list>li:hover h3{color:var(--accent)}
.list-text{display:grid;gap:.5rem;padding-bottom:.5rem}
.list .note{font-weight:900;font-size:.875rem;color:var(--accent)}
.list .text{color:var(--muted);max-width:30em}
.list .photo{aspect-ratio:4/3;background:var(--mat)}
.tags li{font-size:.8125rem;font-weight:900;padding:0 .5rem;border:2px solid var(--ink)}

.story .prose{display:grid;gap:1em;font-size:clamp(1.375rem,2.6vw,2rem);font-weight:400;line-height:1.65;max-width:26em}
.story.has-photo .entry-body{grid-template-columns:minmax(0,1fr) minmax(0,18rem);column-gap:3rem}
.story.has-photo .entry-body>:not(.photo){grid-column:1}
.story.has-photo .photo{grid-column:2;grid-row:1/span 4;aspect-ratio:4/5;background:var(--mat)}

.cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2rem 2.5rem;width:100%;margin-top:1.25rem}
.cols.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.cols.count-1{grid-template-columns:minmax(0,1fr)}
.cols>li{border-top:.1875rem solid var(--line);padding-top:1rem;display:grid;gap:.5rem;align-content:start}
.cols h3{font-size:1.5rem}
.cols p{color:var(--muted);max-width:28em}

.contact{background:var(--accent);color:var(--on-accent);padding:0 0 5rem}
.contact .wrap::before{border-color:transparent;margin-bottom:3rem}
.contact h2{font-size:clamp(2.5rem,7vw,6rem);letter-spacing:-.03em}
.contact .lead{color:inherit;opacity:.9}
.info{width:100%;margin-top:1.5rem;border-top:.1875rem solid currentColor}
.info div{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,9fr);gap:1rem;align-items:baseline;padding:1rem 0;border-bottom:1px solid currentColor}
.info dt{font-size:.875rem;font-weight:900;letter-spacing:.08em}
.info dd{font-size:clamp(1.25rem,3vw,2.25rem);font-weight:900;line-height:1.3;letter-spacing:-.01em}
.info a{text-decoration-thickness:.09em;text-underline-offset:.18em}
.contact .button{background:var(--on-accent);color:var(--accent);border-color:var(--on-accent)}
.contact .button:hover{background:var(--ink);border-color:var(--ink);color:var(--bg)}

.bottom{padding:2rem 0 2.5rem}
.bottom .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem 2rem}
.foot-brand{font-weight:900;min-width:0}
.bottom nav{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;font-size:.875rem;font-weight:900}
.bottom nav a{text-decoration:none;display:inline-flex;align-items:center;min-height:2.75rem}
.credit{flex-basis:100%;color:var(--muted);font-family:var(--sys)}

@media (max-width:56rem){
.site{--gut:7.5rem}
.list>li,.list>li.has-photo{grid-template-columns:minmax(0,1fr);align-items:start}
.list .photo{max-width:22rem}
.hero.has-photo .hero-row{grid-template-columns:var(--gut) minmax(0,1fr)}
.hero.has-photo .hero-text{padding-right:0}
.hero.has-photo h1{font-size:min(4.5rem,calc((100vw - var(--gut) - 5rem) / var(--u)))}
.hero .photo{grid-column:2;max-width:22rem}
.story.has-photo .entry-body{grid-template-columns:minmax(0,1fr)}
.story.has-photo .photo{grid-column:1;grid-row:auto;max-width:22rem}
.cols{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:40rem){
.top nav a:not(.key){display:none}
.mega{margin-top:.5rem}
.hero-row,.hero.has-photo .hero-row{grid-template-columns:minmax(0,1fr);padding:1.25rem 0 3.5rem;gap:1rem}
.hero-text{grid-column:1}
.hero-row>.eyebrow{grid-row:auto}
.hero h1,.hero.has-photo h1{font-size:min(3.25rem,calc((100vw - 2.5rem) / var(--u)))}
.hero .lead{font-size:1.125rem}
.hero .photo{grid-column:1}
.entry .wrap{grid-template-columns:minmax(0,1fr)}
.entry .wrap::before{margin-bottom:.875rem}
.entry .label{margin-bottom:1rem;color:var(--accent)}
.contact .label{color:inherit}
.entry{padding-bottom:3.5rem}
.shots{gap:.5rem}
.shots li:nth-child(n){grid-column:span 3;grid-row:auto}
.shots li:first-child,.shots.count-1 li{grid-column:span 6}
.shots li:first-child .photo{aspect-ratio:4/3}
.shots.count-4 li:last-child,.shots.count-5 li:nth-child(n+4){grid-column:span 3}
.shots.count-4 li:last-child .photo,.shots.count-5 li:nth-child(n+4) .photo{aspect-ratio:4/3}
.info div{grid-template-columns:minmax(0,1fr);gap:0}
.button{flex:1 1 auto;justify-content:center}
}
`;
