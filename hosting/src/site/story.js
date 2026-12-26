import { section } from "./base.js";
import { e, eyebrow, paragraphs, spans, storyShot } from "./parts.js";

// 故事（服務業是「關於我們」、個人作品是「關於我」）的幾種排法。約定見 src/site/base.js 開頭。
// 內容：標題、最多三行的金句、內文（可以分段）、一張照片（可以沒有）。金句沒有就不留位置。

const title = (ctx) => {
  const { story } = ctx.content;
  const text = story.title || ctx.words.story;
  return `${eyebrow(story.eyebrow, text)}\n<h2 id="story">${e(text)}</h2>`;
};
const quote = (ctx) => (ctx.content.story.quote.length ? `<p class="quote">${spans(ctx.content.story.quote)}</p>` : "");
const prose = (ctx) => `<div class="prose">${paragraphs(ctx.content.story.text)}</div>`;

export const VARIANTS = {
  // 金句直排放在最右邊，內文在中間，照片在左。
  side: {
    html(ctx) {
      const shot = storyShot(ctx, { width: 840, height: 1120 }, "fx");
      return section(
        ctx,
        "story",
        "y-side",
        `<div class="story-head">${title(ctx)}</div>
<div class="story-body${ctx.content.story.quote.length ? " has-quote" : ""}">
${quote(ctx)}
${prose(ctx)}
${shot}
</div>`,
        shot ? " has-photo" : "",
      );
    },
    css: `
.y-side .story-head{display:grid;gap:.5rem;margin-bottom:var(--s4);justify-items:start}
.y-side h2{font-size:clamp(1.75rem,3.6vw,2.75rem)}
.y-side .story-body{display:grid;grid-template-columns:minmax(0,1fr);gap:2.5rem clamp(2rem,5vw,4.5rem);align-items:start}
.y-side .story-body.has-quote{grid-template-columns:minmax(0,1fr) auto}
.y-side.has-photo .story-body{grid-template-columns:minmax(0,20rem) minmax(0,1fr)}
.y-side.has-photo .story-body.has-quote{grid-template-columns:minmax(0,20rem) minmax(0,1fr) auto}
.y-side .quote{writing-mode:vertical-rl;font-size:clamp(2rem,3.4vw,2.75rem);letter-spacing:.14em;line-height:1.5;white-space:nowrap;order:3}
.y-side .photo{aspect-ratio:3/4;order:1}
.y-side .prose{order:2;line-height:2.15}
.y-side:not(.has-photo) .story-body:not(.has-quote) .prose{font-size:1.1875rem;max-width:32em}
@media (max-width:60rem){
.y-side.has-photo .story-body,.y-side.has-photo .story-body.has-quote{grid-template-columns:minmax(0,1fr) auto}
.y-side .photo{grid-column:1/-1;aspect-ratio:16/10;order:4}
}
@media (max-width:46rem){
.y-side .story-body,.y-side .story-body.has-quote,.y-side.has-photo .story-body,.y-side.has-photo .story-body.has-quote{grid-template-columns:minmax(0,1fr);gap:2rem}
.y-side .quote{font-size:2rem;justify-self:end;order:0}
}`,
  },

  // 照片在左，右邊是很大的金句與內文；區塊的標題縮成一行小字。
  photo: {
    html(ctx) {
      const shot = storyShot(ctx, { width: 880, height: 1100 }, "fx");
      return section(ctx, "story", "y-photo", `${shot}\n<div class="story-main">\n${title(ctx)}\n${quote(ctx)}\n${prose(ctx)}\n</div>`, shot ? " has-photo" : "");
    },
    css: `
.y-photo .wrap{display:grid;gap:3rem 4.5rem;align-items:center}
.y-photo.has-photo .wrap{grid-template-columns:minmax(0,5fr) minmax(0,7fr)}
.y-photo .photo{aspect-ratio:4/5}
.y-photo .story-main{display:grid;gap:1.25rem;justify-items:start;min-width:0}
.y-photo h2{font-family:var(--body);font-size:1rem;font-weight:var(--wb);letter-spacing:.3em;color:var(--mark);padding:0;border:0;text-decoration:none}
.y-photo .quote{font-size:clamp(2.25rem,5vw,4rem);line-height:1.22}
.y-photo .prose{color:var(--muted)}
.y-photo:not(.has-photo) .story-main{max-width:48rem}
@media (max-width:56rem){
.y-photo.has-photo .wrap{grid-template-columns:minmax(0,1fr)}
.y-photo .photo{aspect-ratio:16/10}
}`,
  },

  // 字在左，照片貼齊螢幕的右邊。
  bleed: {
    html(ctx) {
      const shot = storyShot(ctx, { width: 900, height: 1100 }, "fx flush");
      return `<section class="sec story y-bleed sf-${ctx.surfaces.story ?? "bg"}${shot ? " has-photo" : ""}" aria-labelledby="story">
<div class="story-main">
${title(ctx)}
${quote(ctx)}
${prose(ctx)}
</div>
${shot}
</section>`;
    },
    css: `
.y-bleed{display:grid;grid-template-columns:minmax(1.5rem,1fr) minmax(0,69rem) minmax(1.5rem,1fr);align-items:center}
.y-bleed .story-main{grid-column:2;display:grid;gap:1.5rem;justify-items:start;min-width:0;max-width:44rem}
.y-bleed.has-photo{grid-template-columns:minmax(1.5rem,1fr) minmax(0,33rem) minmax(0,36rem) minmax(0,1fr);column-gap:0}
.y-bleed.has-photo .story-main{padding-right:clamp(2rem,5vw,5rem)}
.y-bleed .photo{grid-column:3/5;min-height:34rem;height:100%;border-top-right-radius:0;border-bottom-right-radius:0}
.y-bleed h2{font-size:clamp(1.75rem,3.6vw,2.75rem)}
.y-bleed .quote{font-size:clamp(1.5rem,2.6vw,2.125rem);color:var(--mark);line-height:1.6}
@media (max-width:56rem){
.y-bleed,.y-bleed.has-photo{grid-template-columns:1.25rem minmax(0,1fr) 1.25rem;row-gap:2.5rem}
.y-bleed.has-photo .story-main{padding-right:0}
.y-bleed .photo{grid-column:2/4;min-height:0;height:auto;aspect-ratio:5/4}
}`,
  },

  // 一封信：內文收在一張卡片裡，照片像拍立得一樣貼在旁邊，下面寫著店名。
  letter: {
    html(ctx) {
      const shot = storyShot(ctx, { width: 900, height: 900 });
      return section(
        ctx,
        "story",
        "y-letter",
        `<div class="letter card on-card">
${title(ctx)}
${quote(ctx)}
${prose(ctx)}
<p class="sign" aria-hidden="true">${e(ctx.content.name)}</p>
</div>
${shot ? `<div class="snap">${shot}</div>` : ""}`,
        shot ? " has-photo" : "",
      );
    },
    css: `
.y-letter .wrap{display:grid;grid-template-columns:minmax(0,46rem);justify-content:center;gap:3rem 4rem;align-items:center}
.y-letter.has-photo .wrap{grid-template-columns:minmax(0,7fr) minmax(0,5fr)}
.y-letter .letter{display:grid;gap:1.25rem;justify-items:start;padding:clamp(1.75rem,5vw,3.5rem)}
.y-letter h2{font-size:clamp(1.5rem,2.8vw,2rem)}
.y-letter .quote{font-size:clamp(1.625rem,3.2vw,2.5rem)}
.y-letter .sign{justify-self:end;font-family:var(--disp);font-weight:var(--wd);letter-spacing:.14em;color:var(--muted)}
.y-letter .sign::before{content:"— "}
.y-letter .snap{width:100%;background:var(--bg-card);padding:.875rem .875rem 3rem;transform:rotate(-3deg);box-shadow:0 1.25rem 2rem -1.25rem rgba(0,0,0,.5);border:var(--edge)}
.y-letter .snap .photo{aspect-ratio:1}
@media (max-width:56rem){
.y-letter.has-photo .wrap{grid-template-columns:minmax(0,1fr)}
.y-letter .snap{max-width:20rem;justify-self:end;margin-top:-1rem}
}`,
  },
};
