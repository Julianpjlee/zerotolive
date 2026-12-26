import { section } from "./base.js";
import { galleryShots } from "./parts.js";

// 照片區（個人作品是「作品」）的幾種排法。只放客戶自己上傳的照片，最多六張；沒有照片整區不出現。
// 個人作品的作品一律完整顯示、不裁切（src/site/base.js 的 .t-portfolio .gallery）。

const shots = (ctx, size, className) => {
  const list = galleryShots(ctx, size);
  return `<ul class="${className} count-${list.length}">${list.map((item) => `<li>${item}</li>`).join("")}</ul>`;
};
const title = (ctx) => `<div class="head"><h2 id="gallery">${ctx.galleryTitle}</h2></div>`;

export const VARIANTS = {
  // 直的照片三欄，中間那一欄往下錯開。
  stagger: {
    html: (ctx) => section(ctx, "gallery", "g-stagger", `${title(ctx)}\n${shots(ctx, { width: 720, height: 960 }, "shots")}`),
    css: `
.g-stagger .shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.25rem}
.g-stagger .photo{aspect-ratio:3/4;border-radius:var(--r)}
.g-stagger li:nth-child(3n+2){margin-top:3rem}
.g-stagger .shots.count-1{grid-template-columns:minmax(0,1fr)}
.g-stagger .shots.count-1 .photo{aspect-ratio:16/9}
.g-stagger .shots.count-2,.g-stagger .shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.g-stagger .shots.count-2 li:nth-child(n),.g-stagger .shots.count-4 li:nth-child(n){margin-top:0}
.g-stagger .shots.count-2 li:nth-child(2n),.g-stagger .shots.count-4 li:nth-child(2n){margin-top:3rem}
@media (max-width:46rem){
.g-stagger .shots,.g-stagger .shots.count-2,.g-stagger .shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
.g-stagger .shots li:nth-child(n){margin-top:0}
.g-stagger .shots li:nth-child(2n){margin-top:1.75rem}
.g-stagger .shots.count-1{grid-template-columns:minmax(0,1fr)}
.g-stagger .shots.count-1 li{margin-top:0}
}`,
  },

  // 第一張特別大，其餘小張緊貼著排。
  mosaic: {
    html: (ctx) => section(ctx, "gallery", "g-mosaic", `${title(ctx)}\n${shots(ctx, { width: 900, height: 900 }, "shots")}`),
    css: `
.g-mosaic .shots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.375rem}
.g-mosaic .photo{aspect-ratio:1;height:100%}
.g-mosaic li:first-child{grid-column:span 2;grid-row:span 2}
.g-mosaic .shots.count-1{grid-template-columns:minmax(0,1fr)}
.g-mosaic .shots.count-1 li:first-child{grid-column:auto;grid-row:auto}
.g-mosaic .shots.count-1 .photo{aspect-ratio:21/9}
.g-mosaic .shots.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.g-mosaic .shots.count-2 li:first-child{grid-column:auto;grid-row:auto}
.g-mosaic .shots.count-2 .photo{aspect-ratio:4/3}
.g-mosaic .shots.count-3 li:nth-child(n+2){grid-column:span 2}
.g-mosaic .shots.count-3 li:nth-child(n+2) .photo{aspect-ratio:2/1}
.g-mosaic .shots.count-4 li:last-child{grid-column:span 2}
.g-mosaic .shots.count-4 li:last-child .photo{aspect-ratio:2/1}
.g-mosaic .shots.count-6 li:last-child{grid-column:span 4}
.g-mosaic .shots.count-6 li:last-child .photo{aspect-ratio:4/1}
@media (max-width:56rem){
.g-mosaic .shots{grid-template-columns:repeat(2,minmax(0,1fr))}
.g-mosaic .shots li:nth-child(n){grid-column:auto;grid-row:auto}
.g-mosaic .shots li:nth-child(n) .photo{aspect-ratio:1}
.g-mosaic .shots li:first-child,.g-mosaic .shots.count-3 li:first-child{grid-column:span 2}
.g-mosaic .shots li:first-child .photo{aspect-ratio:3/2}
.g-mosaic .shots.count-4 li:last-child,.g-mosaic .shots.count-6 li:last-child{grid-column:span 2}
.g-mosaic .shots.count-4 li:last-child .photo,.g-mosaic .shots.count-6 li:last-child .photo{aspect-ratio:2/1}
.g-mosaic .shots.count-2 li:first-child{grid-column:auto}
.g-mosaic .shots.count-2 li .photo{aspect-ratio:4/5}
}`,
  },

  // 每一張都裱了框、留白邊，大小不一地掛在牆上。
  hang: {
    html: (ctx) => section(ctx, "gallery", "g-hang", `${title(ctx)}\n${shots(ctx, { width: 1000, height: 1000 }, "hang")}`),
    css: `
.g-hang .head h2{font-family:var(--body);font-size:1rem;font-weight:400;letter-spacing:.3em;color:var(--mark);display:flex;align-items:center;gap:1.25rem;padding:0;border:0;text-decoration:none}
.g-hang .head{display:block}
.g-hang .head h2::after{content:"";flex:1;height:1px;background:var(--line)}
.g-hang .hang{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3.5rem 4rem}
.g-hang .hang li{width:calc((100% - 8rem) / 3);background:var(--card);padding:clamp(.875rem,2vw,1.75rem);border:.4375rem solid color-mix(in srgb,var(--ink) 82%,var(--bg));box-shadow:0 1.75rem 2.5rem -1.25rem rgba(0,0,0,.6)}
.g-hang .hang li:nth-child(3n+1){width:calc((100% - 8rem) / 3 * 1.2)}
.g-hang .hang li:nth-child(3n+2){width:calc((100% - 8rem) / 3 * .8)}
.g-hang .hang.count-1 li{width:min(100%,34rem)}
.g-hang .hang.count-2 li:nth-child(n){width:calc((100% - 4rem) / 2 * .9)}
.g-hang .photo{aspect-ratio:1;background:var(--card)}
.g-hang .photo img{object-fit:contain}
@media (max-width:56rem){
.g-hang .hang{gap:2.5rem 2rem}
.g-hang .hang li:nth-child(n),.g-hang .hang.count-2 li:nth-child(n){width:calc((100% - 2rem) / 2)}
.g-hang .hang.count-1 li{width:100%}
}
@media (max-width:46rem){
.g-hang .hang li:nth-child(n),.g-hang .hang.count-2 li:nth-child(n){width:100%}
.g-hang .hang li:nth-child(2n){width:78%;margin-left:auto}
}`,
  },

  // 整齊的格子，每一張一樣大。
  grid: {
    html: (ctx) => section(ctx, "gallery", "g-grid", `${title(ctx)}\n${shots(ctx, { width: 900, height: 675 }, "shots")}`),
    css: `
.g-grid .shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.25rem}
.g-grid .photo{aspect-ratio:4/3;border-radius:var(--r);border:var(--edge)}
.g-grid .shots.count-1{grid-template-columns:minmax(0,1fr)}
.g-grid .shots.count-1 .photo{aspect-ratio:21/9}
.g-grid .shots.count-2,.g-grid .shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.g-grid .shots.count-5{grid-template-columns:repeat(6,minmax(0,1fr))}
.g-grid .shots.count-5 li{grid-column:span 2}
.g-grid .shots.count-5 li:nth-child(-n+2){grid-column:span 3}
@media (max-width:46rem){
.g-grid .shots,.g-grid .shots.count-5{grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
.g-grid .shots.count-5 li:nth-child(n){grid-column:auto}
.g-grid .shots li:first-child:nth-last-child(odd){grid-column:span 2}
.g-grid .shots.count-1{grid-template-columns:minmax(0,1fr)}
}`,
  },
};
