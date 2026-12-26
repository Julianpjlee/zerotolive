import { hash, lookKey, parseKey } from "./look.js";
import { paletteCss, SURFACE_CSS } from "./palettes.js";
import { PARTS } from "./site-html.js";
import { BASE, DETAIL_CSS, PHOTO_CSS, TYPE_CSS } from "./site/base.js";

// 每個配色的品牌色在 src/palettes.js（THEME）；這裡照樣匯出，舊的 import 不用改。
export { THEME } from "./palettes.js";

// 一個網站的樣式只由它選到的那幾個選項組起來：共用的底＋配色＋字體＋細節＋照片的處理＋六個區塊各自選到的排法。
// 網址是 /_z/site-<樣子的代號>.<內容的雜湊>.css（siteCssPath()）：
// - 代號裡就是每一軸選了什麼，所以樣式可以只靠網址算出來，不用查資料庫；網站換了樣子就是另一個網址。
// - 雜湊是樣式內容算出來的：我們改了樣式，網址就跟著變，瀏覽器不會拿到舊的那一份，所以可以放心留久一點。
const SECTIONS = ["hero", "items", "features", "story", "contact", "gallery"];
const built = new Map();
const CACHE_MAX = 256;

function assemble({ look, palette }) {
  return [BASE, SURFACE_CSS, paletteCss(palette), TYPE_CSS[look.type], DETAIL_CSS[look.detail], PHOTO_CSS[look.photo], ...SECTIONS.map((axis) => PARTS[axis][look[axis]].css)].join("\n");
}

// key：樣子的代號（lookKey()）。不合規或不認得的回傳 null。
export function siteCss(key) {
  const parsed = parseKey(key);
  if (!parsed) return null;
  if (!built.has(key)) {
    // 記在記憶體裡，數量有上限（組合很多，不能無限制地記）。
    if (built.size >= CACHE_MAX) built.delete(built.keys().next().value);
    const css = assemble(parsed);
    built.set(key, { css, tag: hash(css).toString(36) });
  }
  return built.get(key);
}

// 這份內容的樣式網址。
export function siteCssPath(content) {
  const key = lookKey(content.template, content.look, content.palette);
  const sheet = siteCss(key);
  return sheet ? `/_z/site-${key}.${sheet.tag}.css` : null;
}

// 網址 → { css, fresh }。fresh：網址上的雜湊和現在的樣式一樣（可以留很久）；不一樣（剛改版、舊的頁面）照樣給，但只留一下子。
export function siteCssFor(pathname) {
  const match = /^\/_z\/site-([a-z.]{1,200})\.([a-z0-9]{1,8})\.css$/.exec(pathname);
  if (!match) return null;
  const sheet = siteCss(match[1]);
  return sheet ? { css: sheet.css, fresh: sheet.tag === match[2] } : null;
}
