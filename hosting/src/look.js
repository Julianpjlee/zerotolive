import { KIND_LABELS, PALETTE_IDS, PALETTES } from "./palettes.js";

// 網站的「樣子」（look）：不是一整套寫死的風格，而是十一個各自獨立的選項（軸）加上一個配色，
// 照「搭配規則」組起來。這個檔案只有資料與挑選的邏輯；每個選項的版面在 src/site/*.js，顏色在 src/palettes.js。
//
// 內容裡存的是 look: { hero, items, features, story, contact, gallery, order, rhythm, type, photo, detail } 與 palette，
// 每一個都只能是這裡列出來的名稱。normalize() 會把不認得的、或違反搭配規則的組合換成最接近而且合規的（settle()）。
//
// 加一個選項：
// 1. 在 AXES 那一軸「最後面」加一列（label 是給客戶看的短短幾個字；for 是可以用的版型；needs 是它需要什麼才好看）。
// 2. 在 src/site/<那一軸>.js 的 VARIANTS 加同名的一項（html(ctx) 與 css）。只用共用的變數與零件（見 src/site/base.js 開頭）。
// 3. 需要的話在 RULES 加搭配規則、在 CUES 加提示字。
// 4. 跑 node scripts/look-gate.mjs（實際用瀏覽器畫出來檢查）與 npm test。
// 加一條規則：在 RULES 加一列。when 的每一軸都符合時，only 列出的軸只能是那些值、never 列出的軸不可以是那些值。
// 規則只會讓組合變少；改完跑 tests/look.test.js（每個版型都還要有夠多的組合、舊風格對應的樣子都還合規）。

const ALL = ["food", "service", "portfolio"];

export const AXES = {
  // 第一個畫面怎麼排。needs.photo：沒有照片就少了重點，所以不給沒有照片的版型用。
  hero: {
    vertical: { label: "直排大標題", for: ALL },
    full: { label: "滿版照片", for: ["food", "service"], needs: { photo: true } },
    poster: { label: "色塊配貼紙照片", for: ["food", "service"], needs: { photo: true } },
    split: { label: "照片佔半邊", for: ["food", "service"], needs: { photo: true } },
    sheet: { label: "表單式的開頭", for: ["service", "portfolio"], needs: { items: 2 } },
    name: { label: "名字放到最大", for: ["portfolio", "food"] },
    plate: { label: "展覽說明牌", for: ["portfolio", "service"] },
    masthead: { label: "報頭式置中標題", for: ALL },
    overlap: { label: "標題壓在照片上", for: ["food", "service"], needs: { photo: true } },
    round: { label: "圓形大照片", for: ["food", "service"], needs: { photo: true } },
    card: { label: "一張明信片", for: ALL },
    ledge: { label: "標題配橫幅照片", for: ["food", "service"], needs: { photo: true } },
  },
  // 品項／服務項目／接案項目。
  items: {
    plaques: { label: "直排木牌", for: ["food", "portfolio"] },
    ledger: { label: "菜單列表", for: ALL },
    tiles: { label: "色塊拼貼", for: ALL, needs: { items: 2 } },
    rows: { label: "大字分列", for: ALL },
    sheet: { label: "表格清單", for: ["service", "portfolio"] },
    bigtype: { label: "特大字目錄", for: ALL },
    cards: { label: "說明卡片", for: ALL },
  },
  features: {
    columns: { label: "直排三欄", for: ["food", "portfolio"] },
    strip: { label: "三欄並排", for: ALL },
    bubbles: { label: "左右交錯的便條", for: ALL },
    memo: { label: "一張備忘", for: ALL },
    cells: { label: "格子", for: ALL },
    lines: { label: "標題在左、說明在右", for: ALL },
  },
  story: {
    side: { label: "直排金句", for: ALL },
    photo: { label: "照片在左", for: ALL },
    bleed: { label: "照片貼齊邊緣", for: ALL },
    letter: { label: "一封信", for: ALL },
  },
  contact: {
    table: { label: "一張資料表", for: ALL },
    duo: { label: "標題在左、資料在右", for: ALL },
    card: { label: "一張大卡片", for: ALL },
    stub: { label: "票根", for: ALL },
  },
  gallery: {
    stagger: { label: "高低錯開", for: ALL },
    mosaic: { label: "一大數小", for: ALL },
    hang: { label: "裱框掛牆", for: ALL },
    grid: { label: "整齊的格子", for: ALL },
  },
  // 區塊的順序。
  order: {
    a: { label: "先特色再品項", for: ["food", "service"], list: ["features", "items", "gallery", "story", "contact"] },
    b: { label: "先品項", for: ["food", "service"], list: ["items", "features", "gallery", "story", "contact"] },
    c: { label: "品項後接故事", for: ["food", "service"], list: ["items", "story", "features", "gallery", "contact"] },
    d: { label: "先說故事", for: ["food", "service"], list: ["story", "items", "gallery", "features", "contact"] },
    p: { label: "先作品再項目", for: ["portfolio"], list: ["gallery", "items", "story", "features", "contact"] },
    q: { label: "作品後接自介", for: ["portfolio"], list: ["gallery", "story", "items", "features", "contact"] },
    r: { label: "先項目再作品", for: ["portfolio"], list: ["items", "gallery", "features", "story", "contact"] },
  },
  // 哪一區換一種底色（src/palettes.js 的五種底）。
  rhythm: {
    flat: { label: "全部同一個底", for: ALL, map: {} },
    menu: { label: "品項換底", for: ALL, map: { items: "band", contact: "inv" } },
    tale: { label: "故事換底", for: ALL, map: { story: "band", contact: "accent" } },
    note: { label: "特色換底", for: ALL, map: { features: "band", story: "inv" } },
    dusk: { label: "品項反白", for: ALL, map: { items: "inv", contact: "band" } },
  },
  // 字體的搭配（Google Fonts；都確認過有繁體中文，一組最多兩個字族）。
  type: {
    mincho: { label: "古典明體", for: ALL, fonts: "family=Cactus+Classical+Serif&family=Noto+Serif+TC:wght@400;700" },
    song: { label: "粗宋體", for: ALL, fonts: "family=Noto+Serif+TC:wght@500;900" },
    round: { label: "圓體", for: ALL, fonts: "family=Chiron+GoRound+TC:wght@500;900" },
    gothic: { label: "粗黑體", for: ALL, fonts: "family=Noto+Sans+TC:wght@400;700;900" },
    thin: { label: "細黑體", for: ALL, fonts: "family=Chocolate+Classical+Sans" },
    kai: { label: "楷體", for: ALL, fonts: "family=LXGW+WenKai+TC:wght@400;700" },
    edit: { label: "宋體標題配黑體", for: ALL, fonts: "family=Noto+Serif+TC:wght@700&family=Noto+Sans+TC:wght@400;700" },
    brush: { label: "明體標題配黑體", for: ALL, fonts: "family=Cactus+Classical+Serif&family=Noto+Sans+TC:wght@400;700" },
  },
  // 封面與故事的照片怎麼處理（相簿與品項的照片不動；個人作品的作品永遠原樣）。
  photo: {
    plain: { label: "照片原樣", for: ALL },
    duo: { label: "照片染成單色", for: ALL },
    frame: { label: "照片裱框", for: ALL },
    tilt: { label: "照片歪歪貼上", for: ALL },
    arch: { label: "照片拱形", for: ALL },
    cut: { label: "照片切角", for: ALL },
  },
  // 細節：線、框、圓角、陰影、按鈕與小標的樣子。
  detail: {
    hair: { label: "細線", for: ALL },
    block: { label: "粗框方角", for: ALL },
    soft: { label: "大圓角", for: ALL },
    seal: { label: "印章與雙線", for: ALL },
    tape: { label: "虛線與螢光筆", for: ALL },
    sticker: { label: "粗框圓角加陰影", for: ALL },
  },
};
export const AXIS_IDS = Object.keys(AXES);
export const SECTIONS = ["features", "items", "gallery", "story", "contact"];

// 幾組常用的名單（規則裡用）。
const CLASSICAL = ["mincho", "kai", "brush"];
const SERIF = [...CLASSICAL, "song", "edit"];
const FULL_SAT = ["blueprint", "cobalt", "mango"];

// 搭配規則。when：這些軸都符合（template 是版型、kind 是配色的種類 light／dark／sat、palette 是配色）；
// only：那一軸只能是這些；never：那一軸不可以是這些。why 會出現在文件與測試的訊息裡。
export const RULES = [
  { why: "直排的大標題要用有筆畫粗細的古典字體才站得住", when: { hero: ["vertical"] }, only: { type: CLASSICAL } },
  { why: "直排的木牌、直排三欄、直排金句都是直書，用明體、宋體或楷體", when: { items: ["plaques"] }, only: { type: SERIF } },
  { why: "直排的木牌、直排三欄、直排金句都是直書，用明體、宋體或楷體", when: { features: ["columns"] }, only: { type: SERIF } },
  { why: "直排的木牌、直排三欄、直排金句都是直書，用明體、宋體或楷體", when: { story: ["side"] }, only: { type: SERIF } },
  { why: "細的字壓在深色照片上看不清楚", when: { hero: ["full", "overlap", "ledge"] }, never: { type: ["thin"] } },
  { why: "鮮豔的配色再把照片染色會太吵", when: { kind: ["sat"] }, never: { photo: ["duo"] } },
  { why: "細的字放在鮮豔的底上太弱", when: { kind: ["sat"] }, never: { type: ["thin"] } },
  { why: "個人作品不放示意照片，所以不用靠照片撐場面的開頭", when: { template: ["portfolio"] }, never: { hero: ["full", "poster", "split", "overlap", "round", "ledge"] } },
  { why: "色塊配貼紙是熱鬧的排法，配粗的字與有份量的框", when: { hero: ["poster"] }, only: { type: ["round", "gothic", "song", "edit"], detail: ["sticker", "block", "tape", "soft"] } },
  { why: "表單式的開頭與表格清單靠格線，配細線或粗框", when: { hero: ["sheet"] }, only: { detail: ["block", "hair"] } },
  { why: "表單式的開頭與表格清單靠格線，配細線或粗框", when: { items: ["sheet"] }, only: { detail: ["block", "hair", "seal"] } },
  { why: "票根靠格線", when: { contact: ["stub"] }, only: { detail: ["block", "hair", "tape", "sticker"] } },
  { why: "粗框配細的字會頭重腳輕", when: { detail: ["block", "sticker"] }, never: { type: ["thin", "kai", "mincho"] } },
  { why: "印章與雙線是古典的語彙", when: { detail: ["seal"] }, only: { type: SERIF } },
  { why: "大圓角配圓潤或輕的字", when: { detail: ["soft"] }, only: { type: ["round", "thin", "gothic", "kai", "edit"] } },
  { why: "虛線與螢光筆是手作感，不配正式的明體", when: { detail: ["tape"] }, only: { type: ["round", "kai", "gothic", "edit"] } },
  { why: "歪歪貼上的照片要有框的份量", when: { photo: ["tilt"] }, only: { detail: ["tape", "sticker", "block", "soft"] } },
  { why: "拱形是柔和的形狀", when: { photo: ["arch"] }, only: { detail: ["soft", "hair", "seal"] } },
  { why: "切角是硬的形狀", when: { photo: ["cut"] }, only: { detail: ["block", "hair", "sticker"] } },
  { why: "裱框配大圓角會糊成一團", when: { photo: ["frame"] }, never: { detail: ["soft", "sticker"] } },
  { why: "色塊拼貼靠顏色分塊，細線撐不起來", when: { items: ["tiles"] }, only: { detail: ["soft", "sticker", "block", "tape"] } },
  { why: "警示黃與藍圖是工程的顏色，不適合賣吃的", when: { template: ["food"] }, never: { palette: ["signal", "blueprint"] } },
  { why: "粉色系不適合工程類的表單", when: { hero: ["sheet"] }, never: { palette: ["sakura", "lilac"] } },
  { why: "整頁都是鮮豔的底時，不配直排與印章這種古典的語彙", when: { palette: FULL_SAT }, never: { hero: ["vertical"], detail: ["seal"] } },
  { why: "古典明體配鮮豔的顏色不搭", when: { kind: ["sat"] }, never: { type: ["mincho", "kai", "brush"] } },
  { why: "直排的區塊配粗框會擠", when: { detail: ["block", "sticker"] }, never: { items: ["plaques"], features: ["columns"], story: ["side"] } },
  { why: "同一頁不要兩區都是一樣的卡片", when: { items: ["cards"] }, never: { features: ["cells"], contact: ["card"] } },
  { why: "同一頁不要兩區都是一樣的卡片", when: { items: ["tiles"] }, never: { features: ["bubbles", "cells"] } },
  { why: "同一頁不要兩區都是一樣的分列", when: { items: ["rows", "bigtype"] }, never: { features: ["lines"] } },
  { why: "同一頁不要兩區都是表格", when: { items: ["sheet"] }, never: { features: ["cells"] } },
];

const kindOf = (palette) => PALETTES[palette]?.kind;
// 規則用到的值：十一個軸加上 template、palette、kind。還沒決定的軸是 undefined，用到它的規則先不算。
function broken(facts) {
  for (const rule of RULES) {
    let applies = true;
    for (const [axis, values] of Object.entries(rule.when)) {
      if (facts[axis] === undefined || !values.includes(facts[axis])) {
        applies = false;
        break;
      }
    }
    if (!applies) continue;
    for (const [axis, values] of Object.entries(rule.only ?? {})) if (facts[axis] !== undefined && !values.includes(facts[axis])) return rule;
    for (const [axis, values] of Object.entries(rule.never ?? {})) if (facts[axis] !== undefined && values.includes(facts[axis])) return rule;
  }
  return null;
}
const factsOf = (template, look, palette) => ({ ...look, template, palette, kind: palette === undefined ? undefined : kindOf(palette) });

export const optionsOf = (template, axis) => Object.keys(AXES[axis]).filter((id) => AXES[axis][id].for.includes(template));
export const paletteOptions = () => PALETTE_IDS;

// 這個組合違反了哪一條（回傳那一條的 why）；合規就是 null。
export function problem(template, look, palette) {
  if (!ALL.includes(template) || !look || typeof look !== "object") return "不認得的版型或樣子";
  for (const axis of AXIS_IDS) if (typeof look[axis] !== "string" || !optionsOf(template, axis).includes(look[axis])) return `不認得的選項：${axis}`;
  if (typeof palette !== "string" || !Object.hasOwn(PALETTES, palette)) return "不認得的配色";
  return broken(factsOf(template, look, palette))?.why ?? null;
}
export const valid = (template, look, palette) => problem(template, look, palette) === null;

// 決定的順序：前面的先定，後面的遷就前面的。
const SOLVE_ORDER = ["hero", "palette", "type", "detail", "photo", "items", "features", "story", "contact", "gallery", "order", "rhythm"];

// 照每一軸的「想要的順序」（prefs[axis] 是候選名單，最想要的在前面）找出第一個合規的完整組合。一定找得到：
// 找不到（不應該發生，測試會擋）就回傳 null。
function solve(template, prefs) {
  const chosen = { template };
  const step = (index) => {
    if (index === SOLVE_ORDER.length) return true;
    const axis = SOLVE_ORDER[index];
    for (const value of prefs[axis]) {
      chosen[axis] = value;
      if (axis === "palette") chosen.kind = kindOf(value);
      if (!broken(chosen) && step(index + 1)) return true;
    }
    delete chosen[axis];
    if (axis === "palette") delete chosen.kind;
    return false;
  };
  if (!step(0)) return null;
  return { look: Object.fromEntries(AXIS_IDS.map((axis) => [axis, chosen[axis]])), palette: chosen.palette };
}

// 字串 → 固定的整數（FNV-1a）。同樣的字永遠得到同樣的結果，不靠亂數。
export function hash(value) {
  let h = 0x811c9dc5;
  for (const unit of String(value)) {
    h ^= unit.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}
// 用種子把名單洗牌（每一軸用不同的種子），結果固定。
function shuffled(list, seed) {
  const out = [...list];
  let state = hash(seed) || 1;
  const next = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = next() % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// 舊的七種風格各自對應的樣子（加「樣子」以前存的內容只有 style）。每個版型的第一種是沒有 style 的更舊內容的預設。
export const LEGACY = {
  vertical: { template: "food", look: { hero: "vertical", items: "plaques", features: "columns", story: "side", contact: "table", gallery: "stagger", order: "a", rhythm: "menu", type: "mincho", photo: "plain", detail: "seal" }, palettes: ["washi", "aizome", "matcha"] },
  night: { template: "food", look: { hero: "full", items: "ledger", features: "strip", story: "photo", contact: "duo", gallery: "mosaic", order: "a", rhythm: "tale", type: "song", photo: "duo", detail: "hair" }, palettes: ["ember", "wine", "pine"] },
  pop: { template: "food", look: { hero: "poster", items: "tiles", features: "lines", story: "letter", contact: "duo", gallery: "grid", order: "b", rhythm: "flat", type: "round", photo: "tilt", detail: "sticker" }, palettes: ["tomato", "lemon", "mint"] },
  ticket: { template: "service", look: { hero: "sheet", items: "sheet", features: "strip", story: "letter", contact: "stub", gallery: "grid", order: "b", rhythm: "flat", type: "gothic", photo: "plain", detail: "block" }, palettes: ["signal", "blueprint", "brick"] },
  calm: { template: "service", look: { hero: "split", items: "rows", features: "memo", story: "bleed", contact: "duo", gallery: "stagger", order: "c", rhythm: "flat", type: "thin", photo: "arch", detail: "hair" }, palettes: ["sage", "mist", "lilac"] },
  index: { template: "portfolio", look: { hero: "name", items: "bigtype", features: "strip", story: "letter", contact: "table", gallery: "grid", order: "p", rhythm: "flat", type: "gothic", photo: "plain", detail: "block" }, palettes: ["klein", "vermilion", "noir"] },
  wall: { template: "portfolio", look: { hero: "plate", items: "cards", features: "memo", story: "photo", contact: "duo", gallery: "hang", order: "p", rhythm: "flat", type: "kai", photo: "frame", detail: "hair" }, palettes: ["midnight", "moss", "bordeaux"] },
};
const legacyOf = (template) => Object.keys(LEGACY).filter((id) => LEGACY[id].template === template);
export const defaultLook = (template) => {
  const entry = LEGACY[legacyOf(template)[0]];
  return { look: { ...entry.look }, palette: entry.palettes[0] };
};

// 把任何輸入變成合規的樣子與配色（normalize() 用）：
// - 有 look：每一軸認得的留著，再照決定的順序找出最接近而且合規的（已經合規就原樣回傳）。
// - 沒有 look、有舊的 style：用那個風格對應的樣子；配色是那個風格原本的才留，不然用它的第一個。
// - 都沒有：這個版型的預設。
export function settle(template, input) {
  const base = defaultLook(template);
  const raw = input && typeof input === "object" ? input : {};
  const given = raw.look && typeof raw.look === "object" && !Array.isArray(raw.look) ? raw.look : null;
  if (!given) {
    const legacy = typeof raw.style === "string" && Object.hasOwn(LEGACY, raw.style) && LEGACY[raw.style].template === template ? LEGACY[raw.style] : LEGACY[legacyOf(template)[0]];
    return { look: { ...legacy.look }, palette: typeof raw.palette === "string" && legacy.palettes.includes(raw.palette) ? raw.palette : legacy.palettes[0] };
  }
  const prefs = {};
  for (const axis of AXIS_IDS) {
    const options = optionsOf(template, axis);
    const wanted = typeof given[axis] === "string" && options.includes(given[axis]) ? given[axis] : base.look[axis];
    prefs[axis] = [wanted, ...options.filter((id) => id !== wanted)];
  }
  const wanted = typeof raw.palette === "string" && Object.hasOwn(PALETTES, raw.palette) ? raw.palette : base.palette;
  // 配色要換的時候，先找同一種（淺色／深色／鮮豔）的。
  prefs.palette = [wanted, ...PALETTE_IDS.filter((id) => id !== wanted && kindOf(id) === kindOf(wanted)), ...PALETTE_IDS.filter((id) => kindOf(id) !== kindOf(wanted))];
  return solve(template, prefs) ?? base;
}

// 客戶的話裡出現這些字，就把對應的選項排到前面（一次是一群，不是一個，所以同樣寫「居酒屋」的兩家店還是會不一樣）。
// kind 是配色的種類。由上往下全部都看；同一軸被好幾條提到時，先提到的排比較前面。
export const CUES = [
  { match: /酒|夜|居酒屋|燒烤|燒肉|串燒|炭火|熱炒|宵夜|深夜/, kind: ["dark"], hero: ["full", "overlap", "name"], type: ["song", "edit", "gothic"], items: ["ledger", "bigtype"] },
  { match: /親子|小朋友|孩子|可愛|繽紛|早午餐|手搖|甜甜圈|漢堡|鬆餅|冰|童/, kind: ["sat"], hero: ["poster", "split", "overlap"], type: ["round", "gothic"], detail: ["sticker", "soft", "tape"], items: ["tiles", "cards"] },
  { match: /老屋|老宅|日式|和風|職人|古早|傳統|茶|麵|豆花|漢方|書法|陶/, kind: ["light"], hero: ["vertical", "masthead", "split"], type: ["mincho", "kai", "brush", "song"], detail: ["seal", "hair"], items: ["plaques", "ledger", "rows"] },
  { match: /極簡|放鬆|舒壓|療|美髮|美甲|美容|美睫|瑜珈|溫柔|安靜|花|香氛|按摩/, kind: ["light"], hero: ["split", "masthead", "plate", "overlap"], type: ["thin", "kai", "edit"], detail: ["soft", "hair"], photo: ["arch", "plain", "frame"], items: ["rows", "cards", "ledger"] },
  { match: /專業|工程|維修|水電|施工|安裝|工業|搬家|機車|汽車|冷氣|清潔|修/, hero: ["sheet", "full", "overlap", "poster"], type: ["gothic", "edit", "song"], detail: ["block", "hair", "sticker"], items: ["sheet", "ledger", "bigtype", "tiles"] },
  { match: /插畫|手繪|畫|繪|藝術|寫作|文字|手作|刺繡|花藝/, hero: ["plate", "masthead", "vertical"], type: ["kai", "mincho", "edit", "round"], photo: ["frame", "plain"], gallery: ["hang", "stagger"] },
  { match: /平面|工程師|建築|攝影|剪輯|程式|設計|影像/, hero: ["name", "sheet", "masthead"], type: ["gothic", "edit", "thin", "song"], detail: ["block", "hair"], items: ["bigtype", "rows", "sheet"] },
];

// 依客戶自己寫的字挑一個合規的樣子。同一段話每次結果相同；很像的兩段話（都只寫「咖啡店」）也會不一樣。
// facts：這份內容有什麼（photo：封面有沒有照片；items：品項有幾個），需要它的選項在不夠的時候排到最後。
export function compose(template, seedText, facts = {}) {
  if (!ALL.includes(template)) template = "service";
  const words = String(seedText ?? "");
  const hits = CUES.filter((cue) => cue.match.test(words));
  const meets = (needs = {}) => !(needs.photo && facts.photo === false) && !(needs.items && Number.isInteger(facts.items) && facts.items < needs.items);
  const prefs = {};
  for (const axis of AXIS_IDS) {
    const options = shuffled(optionsOf(template, axis), `${axis}｜${words}`);
    const cued = [...new Set(hits.flatMap((cue) => cue[axis] ?? []))].filter((id) => options.includes(id));
    // 提示字提到的那一群排前面（群裡面還是照洗牌的順序），但十次裡大約有三次不理提示字，免得同一行的店全部長一樣。
    const follow = hash(`聽${axis}｜${words}`) % 10 < 7;
    const ranked = follow && cued.length ? [...options.filter((id) => cued.includes(id)), ...options.filter((id) => !cued.includes(id))] : options;
    prefs[axis] = [...ranked.filter((id) => meets(AXES[axis][id].needs)), ...ranked.filter((id) => !meets(AXES[axis][id].needs))];
  }
  const palettes = shuffled(PALETTE_IDS, `配色｜${words}`);
  const kinds = [...new Set(hits.flatMap((cue) => cue.kind ?? []))];
  prefs.palette = hash(`聽配色｜${words}`) % 10 < 7 && kinds.length ? [...palettes.filter((id) => kinds.includes(kindOf(id))), ...palettes.filter((id) => !kinds.includes(kindOf(id)))] : palettes;
  return solve(template, prefs) ?? defaultLook(template);
}

// 兩個樣子差多少（0 一樣，1 每一軸都不同）。第一個畫面、字體、配色、品項最顯眼，所以比較重。
const WEIGHTS = { hero: 5, type: 3, palette: 3, items: 3, detail: 2, photo: 1, features: 1, story: 1, contact: 1, gallery: 1, order: 1, rhythm: 1 };
const TOTAL = Object.values(WEIGHTS).reduce((sum, value) => sum + value, 0);
export function distance(a, b) {
  let sum = 0;
  for (const axis of AXIS_IDS) if (a.look[axis] !== b.look[axis]) sum += WEIGHTS[axis];
  if (a.palette !== b.palette) sum += kindOf(a.palette) === kindOf(b.palette) ? WEIGHTS.palette / 2 : WEIGHTS.palette;
  return sum / TOTAL;
}

// 「換一個樣子」：替這個網站準備幾個合規、彼此差很多的樣子。結果只跟 (版型, 種子) 有關，所以同一個網站每次看到的都是同一批；
// 第一個畫面盡量每個都不一樣，淺色、深色、鮮豔的配色都要有。
export function alternatives(template, seedText, count = 6) {
  const pool = [];
  const seen = new Set();
  for (let round = 1; round <= 60; round += 1) {
    const candidate = compose(template, `${seedText}｜換${round}`);
    const key = lookKey(template, candidate.look, candidate.palette);
    if (!seen.has(key)) {
      seen.add(key);
      pool.push(candidate);
    }
  }
  const picked = pool.splice(0, 1);
  while (picked.length < count && pool.length) {
    let best = 0;
    let bestScore = -Infinity;
    for (const [index, candidate] of pool.entries()) {
      let score = Math.min(...picked.map((other) => distance(candidate, other)));
      if (picked.some((other) => other.look.hero === candidate.look.hero)) score -= 0.5;
      if (picked.some((other) => other.look.type === candidate.look.type)) score -= 0.1;
      if (!picked.some((other) => kindOf(other.palette) === kindOf(candidate.palette))) score += 0.2;
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    }
    picked.push(pool.splice(best, 1)[0]);
  }
  return picked;
}

// 給客戶看的一句話：「深色、滿版照片、菜單列表、粗宋體」。
export const describe = (look, palette) => [KIND_LABELS[kindOf(palette)], AXES.hero[look.hero].label, AXES.items[look.items].label, AXES.type[look.type].label].join("、");

// 不含配色的代號（修改表單的欄位值用）。
export const shapeKey = (template, look) => [template, ...AXIS_IDS.map((axis) => look[axis])].join(".");

// 樣子的代號：用在樣式的網址。只有小寫英文與點，一定可以解回來。
export const lookKey = (template, look, palette) => [template, ...AXIS_IDS.map((axis) => look[axis]), palette].join(".");
export function parseKey(key) {
  if (typeof key !== "string" || key.length > 200 || !/^[a-z]+(?:\.[a-z]+)+$/.test(key)) return null;
  const parts = key.split(".");
  if (parts.length !== AXIS_IDS.length + 2) return null;
  const [template, ...rest] = parts;
  const palette = rest.pop();
  const look = Object.fromEntries(AXIS_IDS.map((axis, index) => [axis, rest[index]]));
  return valid(template, look, palette) ? { template, look, palette } : null;
}

// 這個樣子可以配哪些配色（修改表單與 AI 用）。
export const palettesFor = (template, look) => PALETTE_IDS.filter((palette) => valid(template, look, palette));

// 每個版型有幾種合規的組合（文件與測試用；要跑一下子，不要在處理請求時呼叫）。
export function countValid(template) {
  const free = ["gallery", "order", "rhythm"].filter((axis) => !RULES.some((rule) => axis in rule.when || axis in (rule.only ?? {}) || axis in (rule.never ?? {})));
  const bound = SOLVE_ORDER.filter((axis) => !free.includes(axis));
  const chosen = { template };
  let total = 0;
  const step = (index) => {
    if (index === bound.length) {
      total += 1;
      return;
    }
    const axis = bound[index];
    for (const value of axis === "palette" ? PALETTE_IDS : optionsOf(template, axis)) {
      chosen[axis] = value;
      if (axis === "palette") chosen.kind = kindOf(value);
      if (!broken(chosen)) step(index + 1);
    }
    delete chosen[axis];
    delete chosen.kind;
  };
  step(0);
  return total * free.reduce((product, axis) => product * optionsOf(template, axis).length, 1);
}
