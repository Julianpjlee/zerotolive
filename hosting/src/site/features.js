import { head, section } from "./base.js";
import { e, units } from "./parts.js";

// 特色（服務業是「特色」、個人作品是「合作方式」）的幾種排法。約定見 src/site/base.js 開頭。
// 內容是最多三項「標題＋一段說明」。不放編號：三項之間沒有先後。

const rows = (ctx, className) =>
  `<ol class="${className} count-${ctx.content.features.list.length}">${ctx.content.features.list.map((row) => `<li><h3${units(row.title) > 9 ? ' class="small"' : ""}>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>`;
const top = (ctx) => head(ctx.content.features, "features", ctx.words.features);

export const VARIANTS = {
  // 從右到左直排著讀的三欄。
  columns: {
    html: (ctx) => section(ctx, "features", "f-columns", `${top(ctx)}\n${rows(ctx, "columns")}`),
    css: `
.f-columns .wrap{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 clamp(2rem,6vw,5rem);align-items:start}
.f-columns .head{order:2;writing-mode:vertical-rl;margin:0;max-height:26rem;gap:.75rem}
.f-columns .head h2{white-space:nowrap;letter-spacing:.2em;padding:0;border:0;text-decoration:none}
.f-columns .head .eyebrow{background:none;transform:none;padding:0;border:0}
.f-columns .head .eyebrow::before{content:none}
.f-columns .head .lead{max-width:none;max-height:22rem}
.f-columns .columns{display:flex;flex-direction:row-reverse;justify-content:space-between;gap:2rem}
.f-columns .columns li{writing-mode:vertical-rl;height:24rem;display:flex;flex-direction:column;gap:1.25rem;padding-left:clamp(1rem,3vw,3rem);border-left:1px solid var(--line)}
.f-columns .columns li:last-child{border-left:0}
.f-columns h3{font-size:2rem;letter-spacing:.14em;white-space:nowrap;line-height:1.3}
.f-columns h3.small{font-size:1.375rem;letter-spacing:.08em}
.f-columns .columns p{color:var(--muted);font-size:1.0625rem;line-height:2.1;letter-spacing:.08em;max-inline-size:22rem}
@media (max-width:60rem){.f-columns .columns li{height:19rem}.f-columns .columns p{max-inline-size:18rem}}
@media (max-width:46rem){
.f-columns .wrap{grid-template-columns:minmax(0,1fr)}
.f-columns .head{order:0;writing-mode:horizontal-tb;max-height:none;margin-bottom:var(--s3)}
.f-columns .head h2{white-space:normal;letter-spacing:.12em}
.f-columns .columns{display:grid;gap:0}
.f-columns .columns li{writing-mode:horizontal-tb;height:auto;gap:.375rem;padding:1.375rem 0;border-left:0;border-top:1px solid var(--line)}
.f-columns h3{white-space:normal;font-size:1.375rem}
.f-columns .columns p{max-inline-size:none;line-height:1.95;letter-spacing:0}
}`,
  },

  // 三欄並排，中間用細線隔開；區塊的標題縮成一行小字。
  strip: {
    html: (ctx) => section(ctx, "features", "f-strip", `${top(ctx)}\n${rows(ctx, "strip")}`),
    css: `
.f-strip .head h2{font-family:var(--body);font-size:1rem;font-weight:var(--wb);letter-spacing:.3em;color:var(--mark);padding:0;border:0;text-decoration:none}
.f-strip .strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.f-strip .strip.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.f-strip .strip.count-1{grid-template-columns:minmax(0,40rem)}
.f-strip .strip li{padding:.25rem 2.25rem;border-left:var(--bw) solid var(--line);display:grid;gap:.75rem;align-content:start}
.f-strip .strip li:first-child{padding-left:0;border-left:0}
.f-strip h3{font-size:clamp(1.5rem,2.6vw,2.125rem);line-height:1.25}
.f-strip .strip p{color:var(--muted);max-width:26em}
@media (max-width:46rem){
.f-strip .strip,.f-strip .strip.count-2{grid-template-columns:minmax(0,1fr)}
.f-strip .strip li,.f-strip .strip li:first-child{padding:1.375rem 0;border-left:0;border-top:1px solid var(--line)}
}`,
  },

  // 一左一右交錯的便條。
  bubbles: {
    html: (ctx) =>
      section(
        ctx,
        "features",
        "f-bubbles",
        `${top(ctx)}
<ol class="bubbles">${ctx.content.features.list.map((row) => `<li class="card on-card"><h3>${e(row.title)}</h3><p>${e(row.text)}</p></li>`).join("")}</ol>`,
      ),
    css: `
.f-bubbles .bubbles{display:grid;gap:1.5rem}
.f-bubbles .bubbles li{width:min(100%,38rem);padding:1.75rem 2rem;display:grid;gap:.375rem}
.f-bubbles .bubbles li:nth-child(2n){justify-self:end}
.f-bubbles .bubbles li:nth-child(2n+1){border-bottom-left-radius:0}
.f-bubbles .bubbles li:nth-child(2n){border-bottom-right-radius:0}
.f-bubbles h3{font-size:clamp(1.5rem,2.8vw,2.125rem);line-height:1.3}
.f-bubbles p{color:var(--muted)}
@media (max-width:46rem){.f-bubbles .bubbles li{padding:1.375rem 1.5rem;width:92%}}`,
  },

  // 收在一塊淡色的備忘裡：標題在左，三項在右。
  memo: {
    html: (ctx) => section(ctx, "features", "f-memo", `<div class="memo card on-card">\n${top(ctx)}\n${rows(ctx, "notes")}\n</div>`),
    css: `
.f-memo .memo{padding:clamp(2rem,6vw,4.5rem);display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:2.5rem 4rem;align-items:start}
.f-memo .head{margin:0}
.f-memo .notes{display:grid}
.f-memo .notes li{display:grid;gap:.375rem;padding:1.375rem 0;border-top:1px solid var(--line)}
.f-memo .notes li:first-child{border-top:0;padding-top:.25rem}
.f-memo h3{font-size:1.5rem;line-height:1.4}
.f-memo .notes p{color:var(--muted)}
@media (max-width:56rem){.f-memo .memo{grid-template-columns:minmax(0,1fr)}}`,
  },

  // 一格一格，上緣一條粗線。
  cells: {
    html: (ctx) => section(ctx, "features", "f-cells", `${top(ctx)}\n${rows(ctx, "cells")}`),
    css: `
.f-cells .cells{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5rem}
.f-cells .cells.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.f-cells .cells.count-1{grid-template-columns:minmax(0,40rem)}
.f-cells .cells li{display:grid;gap:.625rem;align-content:start;padding:1.5rem 1.5rem 1.75rem;background:var(--card);color:var(--on-card);border:var(--card-edge);border-top:.5rem solid var(--mark);border-radius:var(--r)}
.f-cells h3{font-size:1.5rem;line-height:1.35}
.f-cells .cells p{color:var(--card-muted)}
@media (max-width:56rem){.f-cells .cells,.f-cells .cells.count-2{grid-template-columns:minmax(0,1fr);gap:1rem}}`,
  },

  // 一列一項：標題在左、說明在右。
  lines: {
    html: (ctx) => section(ctx, "features", "f-lines", `${top(ctx)}\n${rows(ctx, "lines")}`),
    css: `
.f-lines .wrap{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:2rem 4rem;align-items:start}
.f-lines .head{margin:0}
.f-lines .lines li{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:.5rem 2rem;align-items:baseline;padding:1.5rem 0;border-top:1px solid var(--line)}
.f-lines .lines li:first-child{border-top:var(--bw) solid var(--ink)}
.f-lines h3{font-size:clamp(1.375rem,2.2vw,1.75rem);line-height:1.35}
.f-lines .lines p{color:var(--muted)}
@media (max-width:56rem){.f-lines .wrap{grid-template-columns:minmax(0,1fr)}}
@media (max-width:46rem){.f-lines .lines li{grid-template-columns:minmax(0,1fr)}}`,
  },
};
