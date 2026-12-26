import { ICONS } from "./icons.js";
import { STOCK } from "./stock.js";

// 網站內容的格式。不管內容是 AI 寫的還是客戶改的，都先經過 normalize()：
// 只留認得的欄位、限制長度與數量、版型與配色只能從清單裡選。版面永遠由我們決定。

export const TEMPLATES = {
  food: { label: "餐飲", palettes: ["forest", "terracotta"] },
  service: { label: "服務業", palettes: ["navy", "teal"] },
  portfolio: { label: "個人作品", palettes: ["ink", "plum"] },
};

// 去掉控制字元與看不見的字元，避免用來偽裝內容或把版面撐壞：
// - 控制字元（含 C1）、落單的代理字元。
// - 所有格式字元（\p{Cf}：零寬字元、方向控制、軟連字號、標籤字元……）。表情符號裡的 ZWJ 也會被拿掉，可以接受。
// - 看起來是空白、卻不算空白的韓文填充字元，以及 U+E0000–U+E0FFF 整段。
// - 疊在同一個字上的組合符號最多留兩個。
// 先把原始字串切到 max*4 個 UTF-16 單位再處理，超長的輸入也不會花力氣；最後依「字」裁切，不會切壞一個字。
const INVISIBLE = /[\p{Cf}\p{Cs}\u115f\u1160\u3164\uffa0\u{e0000}-\u{e0fff}]/gu;

function text(value, max, { multiline = false } = {}) {
  if (typeof value !== "string") return "";
  const cleaned = value
    .slice(0, max * 4)
    .replace(INVISIBLE, "")
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g : /[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(INVISIBLE, "")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1");
  const tidy = multiline
    ? cleaned.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : cleaned.replace(/\s+/g, " ").trim();
  return [...tidy].slice(0, max).join("").trim();
}

// 先把陣列切到上限再逐項處理，超長的陣列不會整個跑一遍。
const list = (value, max, map) => (Array.isArray(value) ? value.slice(0, max).map(map).filter(Boolean) : []);
const object = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
// 只能從清單裡選，而且一定要是字串：陣列、物件會被當成字串比對，不可以放行。
const pick = (value, allowed, fallback) => (typeof value === "string" && allowed.includes(value) ? value : fallback);

// 照片只能是「內建示意照片的代號」或「這個網站自己上傳的照片代號」，不接受網址。
// - stock:<代號>：要在 STOCK 清單裡，而且那張照片可以用在這個版型。個人作品版型不放示意照片，
//   免得訪客以為那是本人的作品。
// - upload:<32 個十六進位字元>：客戶上傳的照片。讀取時只會在這個網站自己的照片裡找，寫別人的代號也拿不到。
const UPLOAD = /^upload:[0-9a-f]{32}$/;
function photo(value, template, { stock = true } = {}) {
  if (typeof value !== "string") return "";
  if (UPLOAD.test(value)) return value;
  if (!stock || template === "portfolio" || !value.startsWith("stock:")) return "";
  const id = value.slice(6);
  return Object.hasOwn(STOCK, id) && STOCK[id].templates.includes(template) ? value : "";
}

// 回傳整理過的內容；缺少必要內容（名稱、主標題）時回傳 null。
export function normalize(raw) {
  const input = object(raw);
  const template = pick(input.template, Object.keys(TEMPLATES), "service");
  const palettes = TEMPLATES[template].palettes;
  const hero = object(input.hero);
  const features = object(input.features);
  const items = object(input.items);
  const story = object(input.story);
  const contact = object(input.contact);
  const photos = object(input.photos);

  const content = {
    template,
    palette: pick(input.palette, palettes, palettes[0]),
    name: text(input.name, 24),
    tagline: text(input.tagline, 40),
    hero: { eyebrow: text(hero.eyebrow, 30), // 主標題由寫的人決定在哪裡換行（最多三行），中文自動換行常常斷在奇怪的地方。
      headline: list(typeof hero.headline === "string" ? [hero.headline] : hero.headline, 3, (line) => text(line, 16)), lead: text(hero.lead, 90) },
    features: {
      eyebrow: text(features.eyebrow, 24),
      title: text(features.title, 24),
      lead: text(features.lead, 80),
      list: list(features.list, 3, (item) => {
        const feature = { title: text(object(item).title, 14), text: text(object(item).text, 70) };
        return feature.title && feature.text ? feature : null;
      }),
    },
    items: {
      eyebrow: text(items.eyebrow, 24),
      title: text(items.title, 24),
      lead: text(items.lead, 80),
      list: list(items.list, 6, (item) => {
        const entry = {
          name: text(object(item).name, 16),
          icon: pick(object(item).icon, ICONS, ""),
          note: text(object(item).note, 28),
          text: text(object(item).text, 80),
          tags: list(object(item).tags, 3, (tag) => text(tag, 8)),
          // 個別品項的照片只能是客戶自己上傳的：示意照片放在品項上，會被當成實際商品。
          photo: photo(object(item).photo, template, { stock: false }),
        };
        return entry.name ? entry : null;
      }),
    },
    story: {
      eyebrow: text(story.eyebrow, 24),
      title: text(story.title, 24),
      quote: list(story.quote, 3, (line) => text(line, 14)),
      text: text(story.text, 320, { multiline: true }),
    },
    // 只放客戶自己提供的事實（營業時間、地址、電話……），AI 不可以自己編。
    info: list(input.info, 6, (item) => {
      const row = { label: text(object(item).label, 10), value: text(object(item).value, 60) };
      return row.label && row.value ? row : null;
    }),
    contact: { title: text(contact.title, 28), text: text(contact.text, 80) },
    // hero、story 可以是示意照片或客戶上傳的照片；gallery（作品、店內照片）只能是客戶上傳的。
    photos: {
      hero: photo(photos.hero, template),
      story: photo(photos.story, template),
      gallery: list(photos.gallery, 6, (item) => photo(item, template, { stock: false })),
    },
    // 客戶還沒提供、建議補上的資料。只顯示在完成頁，不會出現在公開網站上。
    missing: list(input.missing, 6, (item) => text(item, 20)),
  };
  return content.name && content.hero.headline.length ? content : null;
}
