import { STYLES } from "./styles.js";
import { MODULES } from "./site-html.js";

// 每個配色的品牌色在 src/styles.js（THEME）；這裡照樣匯出，舊的 import 不用改。
export { THEME } from "./styles.js";

// 每個風格共用的底：歸零、照片的外框、「示意圖」標籤、預覽的橫條。其餘的樣式都在各風格自己的檔案裡。
// 基本的歸零樣式用 :where(.site)，權重是 0，後面單一 class 的 margin、padding 才蓋得過去。
const BASE = `
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0}
.site{--sys:system-ui,-apple-system,"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif;font-family:var(--sys);line-height:1.8;font-size:1rem;-webkit-font-smoothing:antialiased;overflow-x:clip;display:flex;flex-direction:column;min-height:100vh}
.site main{flex:1 0 auto}
:where(.site) :is(h1,h2,h3,p,ol,ul,dl,dd,dt,figure){margin:0;padding:0}
:where(.site) :is(ol,ul){list-style:none}
:where(.site) a{color:inherit}
:where(.site) p{text-wrap:pretty}
:where(.site) :is(h1,h2,h3,p,li,dd,dt,a){overflow-wrap:anywhere}
:where(.site) :is(h1,h2,h3){line-height:1.3;text-wrap:balance}
:where(.site) h1 span,:where(.site) .quote span{display:block}
:where(.site) section{scroll-margin-top:1.5rem}
.site a:focus-visible{outline:3px solid var(--ring,currentColor);outline-offset:3px}
.wrap{width:100%;max-width:72rem;margin:0 auto;padding:0 1.5rem}
.icon{display:block;width:100%;height:100%}
.photo{position:relative;display:block;width:100%;overflow:hidden;isolation:isolate}
.photo img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;object-position:50% 40%;font-size:.75rem}
.stock-tag{position:absolute;right:.625rem;bottom:.625rem;z-index:2;padding:.125rem .5625rem;border-radius:999px;background:rgba(18,18,18,.66);border:1px solid rgba(255,255,255,.55);color:#fff;font-family:var(--sys);font-size:.75rem;font-weight:600;line-height:1.6;letter-spacing:.12em;white-space:nowrap;writing-mode:horizontal-tb}
.tags{display:flex;flex-wrap:wrap;gap:.375rem}
.credit{font-size:.8125rem}
@media (max-width:40rem){.wrap{padding:0 1.25rem}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.site *{transition:none!important;animation:none!important}}
.preview-bar{position:sticky;bottom:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1.25rem;padding:.75rem 1.25rem;background:#fef3c7;color:#451a03;border-top:2px solid #b45309;font-family:system-ui,-apple-system,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;font-size:.9375rem;line-height:1.5}
.preview-bar p{margin:0}
.preview-bar strong{display:inline-block;margin-right:.75rem;font-size:1.0625rem}
.preview-bar a{flex:none;display:inline-flex;align-items:center;min-height:2.75rem;padding:.5rem 1.125rem;border-radius:999px;background:#451a03;color:#fff;font-weight:700;text-decoration:none}
.preview-bar a:focus-visible{outline:3px solid #b45309;outline-offset:2px}
`;

// 一個風格一份樣式（網址 /_z/site-<風格>.css）。不認得的風格回傳 null。
const built = new Map();
export function siteCss(style) {
  if (!Object.hasOwn(STYLES, style)) return null;
  if (!built.has(style)) built.set(style, BASE + MODULES[style].CSS);
  return built.get(style);
}
