import { section } from "./base.js";
import { action, e, info } from "./parts.js";

// 聯絡（餐飲是「來店資訊」）的幾種排法。約定見 src/site/base.js 開頭。
// 資料列與按鈕一律用 parts.js 的 info()、action()：連結的網址只在那裡組。

const title = (ctx) => `<h2 id="contact">${e(ctx.content.contact.title || "聯絡資訊")}</h2>`;
const lead = (ctx) => (ctx.content.contact.text ? `<p class="lead">${e(ctx.content.contact.text)}</p>` : "");
const act = (ctx, className = "button") => (action(ctx.content, className) ? `<p class="buttons">${action(ctx.content, className)}</p>` : "");

export const VARIANTS = {
  // 由上到下：標題、一張資料表、按鈕。
  table: {
    html: (ctx) => section(ctx, "contact", "c-table", `<div class="contact-col">\n${title(ctx)}\n${lead(ctx)}\n${info(ctx.content)}\n${act(ctx)}\n</div>`),
    css: `
.c-table .contact-col{display:grid;gap:1.5rem;max-width:44rem}
.c-table h2{font-size:clamp(1.75rem,3.6vw,2.75rem)}
@media (max-width:46rem){.c-table .button{width:100%}}`,
  },

  // 標題與按鈕在左，資料在右。
  duo: {
    html: (ctx) => section(ctx, "contact", "c-duo", `<div class="contact-head">\n${title(ctx)}\n${lead(ctx)}\n${act(ctx)}\n</div>\n${info(ctx.content)}`),
    css: `
.c-duo .wrap{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:3rem 4.5rem;align-items:start}
.c-duo .contact-head{display:grid;gap:1rem;justify-items:start}
.c-duo h2{font-size:clamp(2.25rem,5vw,3.75rem);line-height:1.18;padding:0;border:0}
.c-duo .info dd{font-family:var(--disp);font-size:1.25rem;line-height:1.6}
@media (max-width:56rem){.c-duo .wrap{grid-template-columns:minmax(0,1fr)}}`,
  },

  // 全部收在一張大卡片裡。
  card: {
    html: (ctx) => section(ctx, "contact", "c-card", `<div class="big card on-card">\n<div class="contact-head">\n${title(ctx)}\n${lead(ctx)}\n${act(ctx)}\n</div>\n${info(ctx.content)}\n</div>`),
    css: `
.c-card .big{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:2.5rem 4rem;padding:clamp(1.75rem,5vw,4rem);align-items:start}
.c-card .contact-head{display:grid;gap:.875rem;justify-items:start}
.c-card h2{font-size:clamp(1.75rem,3.4vw,2.5rem)}
.c-card .button{background:var(--ink);color:var(--bg);border-color:var(--ink)}
@media (max-width:56rem){.c-card .big{grid-template-columns:minmax(0,1fr)}}`,
  },

  // 票根：格線框起來，資料一格一格，最下面一整條是按鈕。
  stub: {
    html: (ctx) =>
      section(
        ctx,
        "contact",
        "c-stub",
        `<div class="stub on-card">
<div class="contact-head">
${title(ctx)}
${lead(ctx)}
</div>
${info(ctx.content)}
${action(ctx.content, "button") ? `<p class="call">${action(ctx.content, "button")}</p>` : ""}
</div>`,
      ),
    css: `
.c-stub .stub{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);border:max(var(--bw),1.5px) solid var(--ink);border-radius:var(--r);overflow:hidden}
.c-stub .contact-head{display:grid;gap:.5rem;justify-items:start;align-content:start;padding:2rem;border-right:max(var(--bw),1.5px) dashed var(--ink)}
.c-stub h2{font-size:clamp(1.75rem,3.4vw,2.5rem);padding:0;border:0}
.c-stub .info{border-top:0}
.c-stub .info div{grid-template-columns:8.5rem minmax(0,1fr);gap:0;padding:0;border-bottom:1px solid var(--ink)}
.c-stub .info div:last-child{border-bottom:0}
.c-stub .info dt{padding:1rem 1.25rem;font-weight:var(--wb);display:flex;align-items:center;border-right:1px solid var(--ink)}
.c-stub .info dd{padding:1rem 1.25rem;font-weight:var(--wb);font-size:1.1875rem;line-height:1.5}
.c-stub .call{grid-column:1/-1;display:grid;border-top:max(var(--bw),1.5px) solid var(--ink)}
.c-stub .call .button{min-height:4.5rem;font-size:1.375rem;border:0;border-radius:0;box-shadow:none}
@media (max-width:56rem){
.c-stub .stub{grid-template-columns:minmax(0,1fr)}
.c-stub .contact-head{border-right:0;border-bottom:max(var(--bw),1.5px) dashed var(--ink);padding:1.5rem 1.25rem}
.c-stub .info div{grid-template-columns:6.5rem minmax(0,1fr)}
.c-stub .call .button{min-height:4rem;font-size:1.25rem}
}`,
  },
};
