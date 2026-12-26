import { e, eyebrow, first, heroShot, jumps, spans, units, widest } from "./parts.js";

// 第一個畫面的排法。每一項：
// - surface：這個畫面的底（頁首跟著它）；over：頁首疊在畫面上；brand："tagline" 表示頁首左上角寫一句話介紹（名字已經在畫面裡很大了）。
// - html(ctx)：回傳 <section class="hero h-<名稱> sf-<底>" id="top">。標題的字級跟著字數走（u-<最長那一行的字數>）。
// - css：全部寫在 .h-<名稱> 底下。
// 每一項都要撐得住：沒有照片、只有一行標題、每一欄塞滿、390 像素寬。

const h1 = (hero, extra = "") => `<h1 class="u-${Math.min(24, widest(hero.headline))} l-${hero.headline.length}${extra}">${spans(hero.headline)}</h1>`;
const lead = (hero) => (hero.lead ? `<p class="lead">${e(hero.lead)}</p>` : "");
const buttons = (ctx) => {
  const links = jumps(ctx);
  return links ? `<p class="buttons">${links}</p>` : "";
};
const open = (name, surface, extra = "") => `<section class="hero h-${name} sf-${surface}${extra}" id="top">`;

// 印章：四個字以內而且都是中文字就整個名字刻上去（兩個字一行），不然只刻第一個字。
const seal = (name) => {
  const chars = [...name];
  const whole = chars.length <= 4 && chars.every((ch) => /\p{Script=Han}/u.test(ch));
  return `<span class="seal s-${whole ? chars.length : 1}" aria-hidden="true">${whole ? e(name) : first(name)}</span>`;
};

export const VARIANTS = {
  // 直排的大標題配一張直的照片，店名刻成一顆印章。
  vertical: {
    surface: "bg",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 960, height: 1280 }, "fx flush");
      const links = buttons(ctx);
      return `${open("vertical", "bg", shot ? " has-photo" : "")}
<div class="hero-grid">
${shot || `<p class="hero-ghost" aria-hidden="true">${first(content.name)}</p>`}
<div class="hero-v">
${h1(content.hero)}
<div class="hero-sign">${eyebrow(content.hero.eyebrow)}${seal(content.name)}</div>
</div>
${content.hero.lead || links ? `<div class="hero-foot">\n${lead(content.hero)}\n${links}\n</div>` : ""}
</div>
</section>`;
    },
    css: `
.h-vertical .seal{flex:none;display:grid;place-items:center;background:var(--btn);color:var(--on-btn);font-family:var(--disp);line-height:1.12;letter-spacing:.04em;border-radius:.1875rem;writing-mode:vertical-rl;text-orientation:upright;padding:.3em .26em;font-size:1.375rem}
.h-vertical .seal.s-4{height:2.9em;width:2.9em;padding:.2em;align-content:center}
.h-vertical .seal.s-1{width:1.7em;height:1.7em;padding:0}
.h-vertical .hero-grid{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 3rem;max-width:72rem;margin:0 auto;padding:4.5rem 1.5rem 4rem;min-height:34rem;align-items:end}
.h-vertical .hero-v{grid-column:2;grid-row:1;align-self:start;display:flex;flex-direction:row-reverse;align-items:flex-start;gap:1.75rem}
.h-vertical .hero-foot{grid-column:1;grid-row:1;display:grid;gap:1.25rem;max-width:23rem}
.h-vertical .hero-ghost{grid-column:1;grid-row:1;align-self:start;font-family:var(--disp);font-weight:var(--wd);font-size:min(19rem,26vw);line-height:.9;color:transparent;-webkit-text-stroke:1.5px var(--mark);margin:-.5rem 0 0 -.04em;user-select:none}
.h-vertical:not(.has-photo) .hero-grid{min-height:38rem}
.h-vertical:not(.has-photo) h1{--h:30rem;--max:7rem}
.h-vertical.has-photo .hero-grid{grid-template-columns:minmax(0,46fr) minmax(0,54fr);grid-template-rows:1fr auto;gap:0;max-width:90rem;padding:0;align-items:stretch}
.h-vertical.has-photo .photo{grid-column:1;grid-row:1/3;min-height:42rem;height:100%}
.h-vertical.has-photo .hero-v{grid-column:2;grid-row:1;padding:4rem clamp(1.5rem,5vw,5rem) 2.5rem}
.h-vertical.has-photo .hero-foot{grid-column:2;grid-row:2;padding:0 clamp(1.5rem,5vw,5rem) 3.5rem}
.h-vertical h1{writing-mode:vertical-rl;--h:34rem;--max:6rem;font-size:min(var(--max),calc(var(--h) / var(--u) * var(--fit)));line-height:1.28;text-wrap:nowrap;white-space:nowrap}
.h-vertical h1.l-3{--max:5rem}
.h-vertical .hero-sign{writing-mode:vertical-rl;display:flex;align-items:center;gap:1.25rem;padding-top:.5rem}
.h-vertical .hero-sign .eyebrow{font-size:.9375rem;letter-spacing:.42em;color:var(--muted);white-space:nowrap;background:none;padding:0;border:0;transform:none;font-weight:400}
.h-vertical .hero-sign .eyebrow::before{content:none}
.h-vertical .lead{font-size:1.0625rem}
@media (max-width:46rem){
.h-vertical .hero-grid,.h-vertical.has-photo .hero-grid{grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;gap:0;padding:0;min-height:0;align-items:stretch;background:none}
.h-vertical.has-photo .photo{grid-column:1;grid-row:1;min-height:0}
.h-vertical .hero-v,.h-vertical.has-photo .hero-v{grid-column:2;grid-row:1;min-height:27rem;padding:1.75rem 1.25rem;gap:.875rem}
.h-vertical:not(.has-photo) .hero-v{grid-column:1/-1}
.h-vertical .hero-ghost{display:none}
.h-vertical .hero-foot,.h-vertical.has-photo .hero-foot{grid-column:1/-1;grid-row:2;padding:1.75rem 1.25rem 2.5rem;max-width:none}
.h-vertical h1,.h-vertical:not(.has-photo) h1{--h:22rem;--max:3.5rem}
.h-vertical h1.l-3{--max:2.75rem}
.h-vertical .hero-sign .eyebrow{font-size:.8125rem;letter-spacing:.3em}
}`,
  },

  // 滿版的照片，大字壓在照片下緣。沒有照片時是一盞燈的光暈。
  full: {
    surface: "scrim",
    over: true,
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 1600, height: 1000 }, "tone");
      return `${open("full", "scrim", shot ? " has-photo" : "")}
${shot || `<span class="lamp" aria-hidden="true"></span>`}
<div class="wrap">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
</section>`;
    },
    css: `
.h-full{position:relative;display:flex;align-items:flex-end;min-height:min(46rem,92vh);padding:9rem 0 4.5rem;overflow:hidden}
.h-full>.photo{position:absolute;inset:0;height:100%}
.h-full>.photo::after{content:"";position:absolute;inset:0;z-index:2;background:linear-gradient(to top,var(--bg) 2%,color-mix(in srgb,var(--bg) 74%,transparent) 38%,color-mix(in srgb,var(--bg) 28%,transparent) 70%,color-mix(in srgb,var(--bg) 62%,transparent))}
.h-full>.photo .stock-tag{top:6rem;bottom:auto;right:1.5rem}
.h-full .lamp{position:absolute;right:-12rem;top:-14rem;width:46rem;height:46rem;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--mark) 55%,transparent),color-mix(in srgb,var(--mark) 14%,transparent) 55%,transparent)}
.h-full .wrap{position:relative;z-index:3;display:grid;gap:1.25rem;justify-items:start}
.h-full h1{font-size:min(calc(8rem * var(--big)),calc((min(100vw,72rem) - 3rem) / var(--u) * var(--fit)));line-height:1.14;text-wrap:nowrap;white-space:nowrap}
.h-full .lead{font-size:1.1875rem;color:var(--ink)}
.h-full .buttons{margin-top:.5rem}
@media (max-width:46rem){
.h-full{min-height:36rem;padding:7rem 0 2.75rem}
.h-full h1{font-size:min(4.25rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)));line-height:1.18}
.h-full .lead{font-size:1.0625rem}
.h-full>.photo .stock-tag{top:5.5rem;right:1.25rem}
.h-full .lamp{width:30rem;height:30rem;right:-12rem;top:-10rem}
}`,
  },

  // 整塊強調色，照片像貼紙一樣歪歪地貼上去，下緣超出色塊。
  poster: {
    surface: "accent",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 1000, height: 1000 }, "sticker");
      return `${open("poster", "accent", shot ? " has-photo" : "")}
<div class="wrap">
<div class="hero-text">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
${shot || `<div class="shapes" aria-hidden="true"><span></span><span></span><span></span></div>`}
</div>
</section>`;
    },
    css: `
.h-poster{position:relative;padding:4.5rem 0 5rem;--btn:var(--ink);--on-btn:var(--bg)}
.h-poster .wrap{display:grid;grid-template-columns:minmax(0,1fr);gap:2rem 3rem;align-items:center}
.h-poster.has-photo .wrap{grid-template-columns:minmax(0,7fr) minmax(0,5fr)}
.h-poster .hero-text{display:grid;gap:1.5rem;justify-items:start;min-width:0;position:relative;z-index:1}
.h-poster h1{font-size:min(calc(8.5rem * var(--big)),calc((min(100vw,72rem) - 3rem) / var(--u) * var(--fit)));line-height:1.16;text-wrap:nowrap;white-space:nowrap}
.h-poster.has-photo h1{font-size:min(calc(7rem * var(--big)),calc((min(100vw,72rem) - 3rem) * .56 / var(--u) * var(--fit)))}
.h-poster .lead{font-size:1.25rem;color:var(--ink);max-width:30em}
.h-poster .sticker{aspect-ratio:1;border:.625rem solid var(--bg-bg);border-radius:max(var(--r),.25rem);transform:rotate(4deg);box-shadow:.75rem .75rem 0 var(--bg-ink);margin-bottom:-9rem;z-index:2}
.h-poster.has-photo+.sec{padding-top:calc(var(--sec) + 6rem)}
.h-poster .shapes{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.h-poster .shapes span{position:absolute;display:block}
.h-poster .shapes span:nth-child(1){right:-5rem;top:3rem;width:22rem;height:22rem;border-radius:50%;background:var(--band-bg)}
.h-poster .shapes span:nth-child(2){right:11rem;bottom:-7rem;width:17rem;height:17rem;border-radius:max(var(--r),.25rem);background:var(--inv-bg);transform:rotate(18deg)}
.h-poster .shapes span:nth-child(3){right:3rem;bottom:5rem;width:8rem;height:8rem;border-radius:50%;background:var(--bg-bg)}
.h-poster:not(.has-photo) .hero-text{max-width:42rem}
@media (max-width:56rem){
.h-poster.has-photo .wrap{grid-template-columns:minmax(0,1fr)}
.h-poster.has-photo h1{font-size:min(7rem,calc((100vw - 3rem) / var(--u) * var(--fit)))}
.h-poster .sticker{max-width:26rem;justify-self:end;margin-bottom:-8rem}
}
@media (max-width:46rem){
.h-poster{padding:2.5rem 0 3rem}
.h-poster h1,.h-poster.has-photo h1{font-size:min(4.25rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.h-poster .lead{font-size:1.125rem}
.h-poster .sticker{width:78%;margin-bottom:-7rem;border-width:.5rem;box-shadow:.5rem .5rem 0 var(--bg-ink)}
.h-poster .shapes span:nth-child(1){width:11rem;height:11rem;right:-3.5rem;top:1rem}
.h-poster .shapes span:nth-child(2){width:8rem;height:8rem;right:1rem;bottom:-4rem}
.h-poster .shapes span:nth-child(3){display:none}
.h-poster.has-photo+.sec{padding-top:calc(var(--sec) + 5rem)}
}`,
  },

  // 照片貼齊螢幕左邊佔一半，字在另一半。沒有照片時那半邊放品項的名稱。
  split: {
    surface: "bg",
    html(ctx) {
      const { content, has } = ctx;
      const shot = heroShot(ctx, { width: 1200, height: 1400 }, "fx flush");
      // 沒有照片時，那半邊放品項的名稱（和下面的清單是同一份，所以不念兩次）。
      const side = shot || (has.items ? `<div class="hero-list" aria-hidden="true">${content.items.list.map((item) => `<span>${e(item.name)}</span>`).join("")}</div>` : "");
      return `${open("split", "bg", side ? " split" : "")}
${side}
<div class="hero-text">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
</section>`;
    },
    css: `
.h-split{display:grid;grid-template-columns:minmax(0,1fr);max-width:72rem;margin:0 auto;padding:5rem 1.5rem 6rem;width:100%}
.h-split.split{grid-template-columns:minmax(0,1fr) minmax(0,1fr);max-width:none;padding:0;align-items:center}
.h-split>.photo,.h-split .hero-list{min-height:40rem;height:100%}
.h-split>.photo{border-top-left-radius:0;border-bottom-left-radius:0}
.h-split .hero-list{display:flex;flex-direction:column;justify-content:flex-end;gap:.25rem;padding:4rem clamp(1.5rem,5vw,5rem);font-family:var(--disp);font-weight:var(--wd);font-size:clamp(1.75rem,3.4vw,3rem);line-height:1.5;background:var(--band-bg);color:var(--band-mark);border-radius:0 var(--r) var(--r) 0}
.h-split .hero-text{display:grid;gap:1.75rem;justify-items:start;min-width:0}
.h-split.split .hero-text{padding:4rem clamp(1.5rem,6vw,6rem);max-width:42rem}
.h-split h1{font-size:min(calc(4.5rem * var(--big)),calc((min(50vw,42rem) - 2 * clamp(1.5rem,6vw,6rem)) / var(--u) * var(--fit)));line-height:1.4;text-wrap:nowrap;white-space:nowrap}
.h-split:not(.split) h1{font-size:min(5.5rem,calc((min(100vw,72rem) - 3rem) / var(--u) * var(--fit)))}
.h-split .lead{font-size:1.125rem;max-width:28em}
@media (max-width:46rem){
.h-split,.h-split.split{grid-template-columns:minmax(0,1fr);padding:0}
.h-split>.photo{min-height:0;height:auto;aspect-ratio:5/4;margin-right:1.25rem;width:auto}
.h-split .hero-list{min-height:0;height:auto;margin-right:1.25rem;padding:2.5rem 1.25rem 2rem;font-size:1.75rem}
.h-split .hero-text,.h-split.split .hero-text{padding:2.5rem 1.25rem 2.5rem;gap:1.25rem;grid-row:1}
.h-split h1,.h-split:not(.split) h1{font-size:min(3rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.h-split:not(.split){padding:1rem 0}
}`,
  },

  // 一張填好的表單：標題一格、打了勾的項目一格、照片一格。
  sheet: {
    surface: "bg",
    html(ctx) {
      const { content, has } = ctx;
      const shot = heroShot(ctx, { width: 1600, height: 640 });
      return `${open("sheet", "bg")}
<div class="wrap">
<div class="form${has.items ? " has-list" : ""}">
<div class="cell title">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
${
  has.items
    ? `<div class="cell checks">
<p class="label">${ctx.words.items}</p>
<ul>${content.items.list.map((item) => `<li><span class="box" aria-hidden="true"></span>${e(item.name)}</li>`).join("")}</ul>
</div>`
    : ""
}
${shot ? `<div class="cell shot">${shot}</div>` : ""}
</div>
</div>
</section>`;
    },
    css: `
.h-sheet{padding:1.25rem 0 var(--s4)}
.h-sheet .form{display:grid;grid-template-columns:minmax(0,1fr);border:var(--bw) solid var(--ink);background:var(--card);color:var(--on-card)}
.h-sheet .form.has-list{grid-template-columns:minmax(0,8fr) minmax(0,4fr)}
.h-sheet .cell{padding:1.75rem 2rem;min-width:0}
.h-sheet .title{display:grid;gap:1.25rem;justify-items:start;align-content:center;padding:4rem 2.5rem 3.5rem;--ink:var(--on-card);--muted:var(--card-muted);--mark:var(--card-mark);--bg:var(--card)}
.h-sheet h1{font-size:min(calc(6rem * var(--big)),calc((min(100vw,72rem) - 3rem) * .58 / var(--u) * var(--fit)));line-height:1.2;text-wrap:nowrap;white-space:nowrap}
.h-sheet .form:not(.has-list) h1{font-size:min(7rem,calc((min(100vw,72rem) - 8rem) / var(--u) * var(--fit)))}
.h-sheet .lead{font-size:1.125rem;max-width:32em}
.h-sheet .checks{background:var(--accent-bg);color:var(--accent-ink);border-left:var(--bw) solid var(--ink);display:flex;flex-direction:column;align-items:flex-start;padding-top:2rem}
.h-sheet .label{display:inline-block;background:var(--accent-ink);color:var(--accent-bg);padding:.0625rem .625rem;font-size:.8125rem;font-weight:var(--wb);letter-spacing:.2em}
.h-sheet .checks ul{display:grid;gap:.875rem;margin:auto 0;padding:1.5rem 0}
.h-sheet .checks li{display:flex;align-items:center;gap:.875rem;font-family:var(--disp);font-weight:var(--wd);font-size:1.375rem;line-height:1.3}
.h-sheet .box{flex:none;position:relative;display:inline-block;width:1.375rem;height:1.375rem;border:2px solid currentColor}
.h-sheet .box::after{content:"";position:absolute;left:.3125rem;top:.0625rem;width:.4375rem;height:.8125rem;border:solid currentColor;border-width:0 3px 3px 0;transform:rotate(40deg)}
.h-sheet .shot{grid-column:1/-1;padding:0;border-top:var(--bw) solid var(--ink)}
.h-sheet .shot .photo{aspect-ratio:5/2}
@media (max-width:46rem){
.h-sheet .form.has-list{grid-template-columns:minmax(0,1fr)}
.h-sheet .cell{padding:1.375rem 1.25rem}
.h-sheet .title{padding:2.25rem 1.25rem 2rem}
.h-sheet h1,.h-sheet .form:not(.has-list) h1{font-size:min(4rem,calc((100vw - 5.25rem) / var(--u) * var(--fit)))}
.h-sheet .checks{border-left:0;border-top:var(--bw) solid var(--ink)}
.h-sheet .checks ul{margin:0;padding:1rem 0 .25rem}
.h-sheet .checks li{font-size:1.25rem}
.h-sheet .shot .photo{aspect-ratio:16/10}
}`,
  },

  // 名字放到整個畫面那麼寬，標題在下面。
  name: {
    surface: "bg",
    brand: "tagline",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 800, height: 1000 }, "fx");
      return `${open("name", "bg", shot ? " has-photo" : "")}
<div class="wrap">
<p class="mega n-${Math.min(24, units(content.name))}">${e(content.name)}</p>
<div class="hero-row">
<div class="hero-eye"${eyebrow(content.hero.eyebrow, content.tagline) ? "" : ' aria-hidden="true"'}>${eyebrow(content.hero.eyebrow, content.tagline)}</div>
<div class="hero-text">
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
${shot}
</div>
</div>
</section>`;
    },
    css: `
${Array.from({ length: 24 }, (_, i) => `.n-${i + 1}{--n:${i + 1}}`).join("")}
.h-name{--gut:clamp(6rem,15vw,11rem)}
.h-name .mega{font-family:var(--disp);font-weight:var(--wd);font-size:min(22rem,calc((min(100vw,72rem) - 3rem) / var(--n) * .97));line-height:1.08;letter-spacing:-.02em;white-space:nowrap;margin:.06em 0 .1em;overflow-wrap:normal}
.h-name .hero-row{display:grid;grid-template-columns:var(--gut) minmax(0,1fr);gap:1.5rem 0;border-top:max(var(--bw),3px) solid var(--ink);padding:2rem 0 5rem}
.h-name.has-photo .hero-row{grid-template-columns:var(--gut) minmax(0,1fr) minmax(0,20rem)}
.h-name.has-photo .hero-text{padding-right:3rem}
.h-name .hero-text{grid-column:2;display:grid;gap:1.25rem;justify-items:start;align-content:start;min-width:0}
.h-name h1{font-size:min(calc(4.5rem * var(--big)),calc((min(100vw,72rem) - var(--gut) - 5rem) / var(--u) * var(--fit)));text-wrap:nowrap;white-space:nowrap}
.h-name.has-photo h1{font-size:min(4.5rem,calc((min(100vw,72rem) - var(--gut) - 27rem) / var(--u) * var(--fit)))}
.h-name .lead{font-size:1.25rem;max-width:30em}
.h-name .photo{aspect-ratio:4/5}
@media (max-width:56rem){
.h-name.has-photo .hero-row{grid-template-columns:var(--gut) minmax(0,1fr)}
.h-name.has-photo .hero-text{padding-right:0}
.h-name.has-photo h1{font-size:min(4.5rem,calc((100vw - var(--gut) - 5rem) / var(--u) * var(--fit)))}
.h-name .photo{grid-column:2;max-width:22rem}
}
@media (max-width:46rem){
.h-name .mega{font-size:min(22rem,calc((100vw - 2.5rem) / var(--n) * .97));margin-top:.5rem}
.h-name .hero-row,.h-name.has-photo .hero-row{grid-template-columns:minmax(0,1fr);padding:1.25rem 0 3.5rem;gap:1rem}
.h-name .hero-text{grid-column:1}
.h-name h1,.h-name.has-photo h1{font-size:min(3.25rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.h-name .lead{font-size:1.125rem}
.h-name .photo{grid-column:1}
}`,
  },

  // 一面牆：大標題在左，右下角一張展覽說明牌（名稱、身分、一句話介紹）。
  plate: {
    surface: "bg",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 800, height: 1000 }, "fx");
      const { hero } = content;
      return `${open("plate", "bg", shot ? " has-photo" : "")}
<div class="wrap">
<div class="hero-text">
${hero.lead ? `<p class="hello">${e(hero.lead)}</p>` : ""}
${h1(hero)}
${buttons(ctx)}
</div>
<div class="hero-side">
${shot}
<div class="label card on-card">
<p class="label-name">${e(content.name)}</p>
${hero.eyebrow && !content.tagline.includes(hero.eyebrow) ? `<p class="label-role">${e(hero.eyebrow)}</p>` : ""}
${content.tagline ? `<p class="label-note">${e(content.tagline)}</p>` : ""}
</div>
</div>
</div>
</section>`;
    },
    css: `
.h-plate{position:relative;padding:5.5rem 0 6rem;background-image:radial-gradient(60rem 34rem at 28% 42%,var(--band-bg),transparent 70%)}
.h-plate .wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,19rem);gap:3rem 4rem;align-items:end}
.h-plate .hero-text{display:grid;gap:1.75rem;justify-items:start;min-width:0}
.h-plate .hello{font-size:1.375rem;color:var(--mark);letter-spacing:.08em}
.h-plate h1{font-size:min(calc(6.5rem * var(--big)),calc((min(100vw,72rem) - 26rem) / var(--u) * var(--fit)));line-height:1.28;text-wrap:nowrap;white-space:nowrap}
.h-plate .hero-side{display:grid;gap:1.5rem;justify-items:start;min-width:0}
.h-plate .photo{aspect-ratio:4/5}
.h-plate .label{width:100%;padding:1.25rem 1.5rem 1.375rem;display:grid;gap:.25rem;line-height:1.7;box-shadow:0 .75rem 1.5rem -.75rem rgba(0,0,0,.45)}
.h-plate .label-name{font-family:var(--disp);font-weight:var(--wd);font-size:1.375rem;letter-spacing:.08em}
.h-plate .label-role{font-size:.9375rem;letter-spacing:.12em;color:var(--muted);padding-bottom:.5rem;border-bottom:1px solid var(--line);margin-bottom:.375rem}
.h-plate .label-note{color:var(--muted)}
@media (max-width:56rem){
.h-plate .wrap{grid-template-columns:minmax(0,1fr)}
.h-plate h1{font-size:min(6rem,calc((100vw - 3rem) / var(--u) * var(--fit)))}
.h-plate .hero-side{grid-template-columns:minmax(0,14rem) minmax(0,1fr);align-items:end}
.h-plate .hero-side>:only-child{grid-column:1/-1;max-width:24rem}
}
@media (max-width:46rem){
.h-plate{padding:3rem 0 3.5rem}
.h-plate .hello{font-size:1.1875rem}
.h-plate h1{font-size:min(3.75rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.h-plate .hero-side{grid-template-columns:minmax(0,1fr)}
.h-plate .hero-side .photo{max-width:15rem}
}`,
  },

  // 報頭：上下兩條線夾著置中的大標題，上面一行小字（小標在左、一句話介紹在右），照片是下面一條寬的橫幅。
  masthead: {
    surface: "bg",
    html(ctx) {
      const { content } = ctx;
      const { hero } = content;
      const shot = heroShot(ctx, { width: 1600, height: 640 }, "fx");
      const left = hero.eyebrow;
      const right = content.tagline && !content.tagline.includes(hero.eyebrow || "\u0000") ? content.tagline : "";
      const links = buttons(ctx);
      return `${open("masthead", "bg", shot ? " has-photo" : "")}
<div class="wrap">
<div class="mast">
${left || right ? `<p class="mast-line">${left ? `<span>${e(left)}</span>` : ""}${right ? `<span>${e(right)}</span>` : ""}</p>` : ""}
${h1(hero)}
</div>
${hero.lead || links ? `<div class="mast-foot">\n${lead(hero)}\n${links}\n</div>` : ""}
${shot}
</div>
</section>`;
    },
    css: `
.h-masthead{padding:2.5rem 0 var(--s5)}
.h-masthead .mast{border-top:max(var(--bw),3px) solid var(--ink);border-bottom:1px solid var(--ink);padding:0 0 2.75rem;text-align:center}
.h-masthead .mast-line{display:flex;justify-content:space-between;gap:.25rem 2rem;flex-wrap:wrap;padding:.625rem 0;border-bottom:1px solid var(--ink);font-size:.8125rem;letter-spacing:.2em;color:var(--muted);text-align:left;margin-bottom:2.75rem}
.h-masthead .mast-line span:only-child{margin:0 auto}
.h-masthead .mast:not(:has(.mast-line)){padding-top:2.75rem}
.h-masthead h1{font-size:min(calc(7.5rem * var(--big)),calc((min(100vw,72rem) - 4rem) / var(--u) * var(--fit)));line-height:1.2;text-wrap:nowrap;white-space:nowrap}
.h-masthead .mast-foot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:1.25rem 3rem;padding:1.75rem 0 0}
.h-masthead .mast-foot>:only-child{margin:0 auto}
.h-masthead .lead{font-size:1.125rem;max-width:30em}
.h-masthead .photo{aspect-ratio:5/2;margin-top:2.5rem}
@media (max-width:46rem){
.h-masthead{padding:1.25rem 0 var(--s4)}
.h-masthead .mast{padding-bottom:2rem}
.h-masthead .mast-line{margin-bottom:2rem;letter-spacing:.12em}
.h-masthead .mast:not(:has(.mast-line)){padding-top:2rem}
.h-masthead h1{font-size:min(4rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.h-masthead .photo{aspect-ratio:4/3;margin-top:2rem}
}`,
  },

  // 照片貼齊右邊，標題一行一行壓在照片的左緣，每一行都有自己的底。沒有照片時是一塊強調色，上面是名稱的第一個字。
  overlap: {
    surface: "bg",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 1200, height: 1500 }, "fx flush");
      return `${open("overlap", "bg", shot ? " has-photo" : "")}
<div class="ov-grid">
${shot || `<div class="ov-block" aria-hidden="true">${first(content.name)}</div>`}
<div class="hero-text">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
</div>
</section>`;
    },
    css: `
.h-overlap{padding:2.5rem 0 var(--s5)}
.h-overlap .ov-grid{display:grid;grid-template-columns:minmax(1.5rem,1fr) minmax(0,30rem) minmax(0,42rem) minmax(0,1fr);align-items:center}
.h-overlap .photo,.h-overlap .ov-block{grid-column:3/5;grid-row:1;aspect-ratio:auto;min-height:38rem;height:100%;border-top-right-radius:0;border-bottom-right-radius:0}
.h-overlap .ov-block{display:grid;place-items:center;background:var(--accent-bg);color:var(--accent-ink);font-family:var(--disp);font-weight:var(--wd);font-size:clamp(10rem,24vw,20rem);line-height:1;border-radius:var(--r) 0 0 var(--r)}
.h-overlap .hero-text{grid-column:2/4;grid-row:1;position:relative;z-index:2;display:grid;gap:1.5rem;justify-items:start;padding:3rem 0;min-width:0;max-width:44rem}
.h-overlap h1{font-size:min(calc(6rem * var(--big)),calc((min(100vw,72rem) - 3rem) * .6 / var(--u) * var(--fit)));line-height:1.1;text-wrap:nowrap;white-space:nowrap;display:grid;justify-items:start;gap:.12em}
.h-overlap h1 span{background:var(--bg);padding:.06em .22em .1em;margin-left:-.22em;border-radius:min(var(--r),.5rem)}
.h-overlap .lead,.h-overlap .hero-text>.eyebrow{max-width:26rem}
.h-overlap .lead{font-size:1.125rem}
.h-overlap .lead,.h-overlap .buttons{max-width:27rem}
@media (max-width:60rem){
.h-overlap .ov-grid{grid-template-columns:1.5rem minmax(0,1fr) minmax(0,1fr) 0}
.h-overlap .hero-text{grid-column:2/4}
.h-overlap .lead,.h-overlap .buttons,.h-overlap .hero-text>.eyebrow{max-width:46%}
}
@media (max-width:46rem){
.h-overlap{padding:1rem 0 var(--s4)}
.h-overlap .ov-grid{grid-template-columns:1.25rem minmax(0,1fr) 1.25rem}
.h-overlap .photo,.h-overlap .ov-block{grid-column:2/4;grid-row:1;min-height:0;height:auto;aspect-ratio:4/3}
.h-overlap .ov-block{font-size:9rem}
.h-overlap .hero-text{grid-column:2;grid-row:2;padding:0 0 1rem;margin-top:-2.25rem;gap:1.125rem}
.h-overlap h1{font-size:min(3.75rem,calc((100vw - 3.5rem) / var(--u) * var(--fit)))}
.h-overlap .lead,.h-overlap .buttons,.h-overlap .hero-text>.eyebrow{max-width:none}
}`,
  },
  // 一個很大的圓形照片，從右上角探出畫面。沒有照片時是一個強調色的圓，裡面是名稱的第一個字。
  round: {
    surface: "bg",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 1000, height: 1000 }, "tone");
      return `${open("round", "bg", shot ? " has-photo" : "")}
<div class="wrap">
<div class="hero-text">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
<div class="disc">${shot || `<span class="disc-fill" aria-hidden="true">${first(content.name)}</span>`}</div>
</div>
</section>`;
    },
    css: `
.h-round{padding:3rem 0 var(--s5);overflow:clip}
.h-round .wrap{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:2rem 3rem;align-items:center}
.h-round .hero-text{display:grid;gap:1.5rem;justify-items:start;min-width:0;position:relative;z-index:1}
.h-round h1{font-size:min(calc(6rem * var(--big)),calc((min(100vw,72rem) - 3rem) * .56 / var(--u) * var(--fit)));line-height:1.2;text-wrap:nowrap;white-space:nowrap}
.h-round .lead{font-size:1.125rem;max-width:28em}
.h-round .disc{width:128%;aspect-ratio:1;margin:-5rem -28% -1rem 0;border-radius:50%;box-shadow:0 0 0 .875rem var(--bg),0 0 0 calc(.875rem + max(var(--bw),1px)) var(--ink)}
.h-round .photo,.h-round .disc-fill{width:100%;height:100%;border-radius:50%}
.h-round .disc-fill{display:grid;place-items:center;background:var(--accent-bg);color:var(--accent-ink);font-family:var(--disp);font-weight:var(--wd);font-size:clamp(9rem,22vw,18rem);line-height:1}
.h-round .stock-tag{right:50%;bottom:1.25rem;transform:translateX(50%)}
@media (max-width:46rem){
.h-round{padding:1.5rem 0 var(--s4)}
.h-round .wrap{grid-template-columns:minmax(0,1fr)}
.h-round h1{font-size:min(4rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.h-round .disc{grid-row:1;width:78%;margin:0 -3.5rem 0 auto}
.h-round .disc-fill{font-size:9rem}
}`,
  },

  // 一張明信片：照片在上、字在下，整張卡片放在換了底色的畫面中間偏左。
  card: {
    surface: "band",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 1600, height: 800 });
      return `${open("card", "band", shot ? " has-photo" : "")}
<div class="wrap">
<div class="post card on-card">
${shot}
<div class="post-text">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
${lead(content.hero)}
${buttons(ctx)}
</div>
</div>
<p class="post-name" aria-hidden="true">${e(content.name)}</p>
</div>
</section>`;
    },
    css: `
.h-card{padding:2.5rem 0 var(--s5)}
.h-card .wrap{display:grid;grid-template-columns:minmax(0,54rem) minmax(0,1fr);gap:2rem;align-items:end}
.h-card .post{overflow:hidden;box-shadow:0 2rem 3rem -2rem rgba(0,0,0,.45),var(--shadow)}
.h-card .photo{aspect-ratio:2/1}
.h-card .post-text{display:grid;gap:1.25rem;justify-items:start;padding:clamp(1.75rem,4vw,3.25rem)}
.h-card h1{font-size:min(calc(5.25rem * var(--big)),calc((min(100vw - 3rem,54rem) - 2 * clamp(1.75rem,4vw,3.25rem)) / var(--u) * var(--fit)));line-height:1.2;text-wrap:nowrap;white-space:nowrap}
.h-card .lead{font-size:1.125rem}
.h-card .post-name{writing-mode:vertical-rl;font-family:var(--disp);font-weight:var(--wd);font-size:clamp(1.5rem,3vw,2.5rem);letter-spacing:.3em;color:var(--mark);justify-self:end;white-space:nowrap;max-height:24rem;overflow:hidden}
@media (max-width:60rem){.h-card .wrap{grid-template-columns:minmax(0,1fr)}.h-card .post-name{display:none}}
@media (max-width:46rem){
.h-card{padding:1.25rem 0 var(--s4)}
.h-card .photo{aspect-ratio:3/2}
.h-card h1{font-size:min(3.75rem,calc((100vw - 2.5rem - 3.5rem) / var(--u) * var(--fit)))}
}`,
  },

  // 標題在左、引言與按鈕在右排成一列，下面是一張貼齊螢幕兩邊的橫幅照片。
  ledge: {
    surface: "bg",
    html(ctx) {
      const { content } = ctx;
      const shot = heroShot(ctx, { width: 1600, height: 600 }, "tone");
      const links = buttons(ctx);
      return `${open("ledge", "bg", shot ? " has-photo" : "")}
<div class="wrap">
<div class="ledge-head">
${eyebrow(content.hero.eyebrow)}
${h1(content.hero)}
</div>
${content.hero.lead || links ? `<div class="ledge-side">\n${lead(content.hero)}\n${links}\n</div>` : ""}
</div>
${shot}
</section>`;
    },
    css: `
.h-ledge{padding:3.5rem 0 0}
.h-ledge:not(.has-photo){padding-bottom:var(--s5);border-bottom:var(--rule)}
.h-ledge .wrap{display:grid;grid-template-columns:minmax(0,8fr) minmax(0,4fr);gap:2rem 3rem;align-items:end;padding-bottom:3rem}
.h-ledge .ledge-head{display:grid;gap:1.25rem;justify-items:start;min-width:0}
.h-ledge h1{font-size:min(calc(7rem * var(--big)),calc((min(100vw,72rem) - 3rem) * .64 / var(--u) * var(--fit)));line-height:1.14;text-wrap:nowrap;white-space:nowrap}
.h-ledge .ledge-side{display:grid;gap:1.25rem;justify-items:start;padding-bottom:.5rem;border-top:max(var(--bw),2px) solid var(--ink);padding-top:1.25rem}
.h-ledge .lead{font-size:1.0625rem}
.h-ledge>.photo{aspect-ratio:8/3;max-height:30rem}
@media (max-width:56rem){
.h-ledge .wrap{grid-template-columns:minmax(0,1fr);padding-bottom:2rem}
.h-ledge h1{font-size:min(5rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
}
@media (max-width:46rem){
.h-ledge{padding-top:2rem}
.h-ledge h1{font-size:min(4rem,calc((100vw - 2.5rem) / var(--u) * var(--fit)))}
.h-ledge>.photo{aspect-ratio:4/3}
}`,
  },
};
