// 風格：同一種版型（餐飲、服務業、個人作品）底下，長相完全不同的幾套設計。
// 這個檔案只有資料（名稱、說明、配色、字體），版面在 src/site/<風格>.js。
//
// 規則：兩個風格一定要在「結構」上不一樣（第一個畫面怎麼排、每一區長什麼樣、字體、照片怎麼放），
// 不可以只是換顏色；只換顏色的是同一個風格底下的「配色」。
//
// 加一個風格：
// 1. 在 STYLES 加一列：template、label（給客戶看的名稱）、blurb（一句話說明）、palettes（至少兩個，第一個是預設）、
//    fonts（Google Fonts 的 css2 網址參數，最多兩個中文字體；先確認那個字體有繁體中文的字）、icons（品項的小圖示會不會出現）。
// 2. 在 PALETTES 替每個配色加一列：label、brand／on（分頁小圖示與 theme-color 用，要和 CSS 裡的顏色一致）。配色的名稱全部不可以重複。
// 3. 新增 src/site/<風格>.js，匯出 ORDER（區塊順序）、render(ctx)、CSS；在 src/site-html.js 的 MODULES 登記。
// 4. 在 CUES 決定哪些字會選到它；tests/hosting.test.js 會對每個風格跑「沒有照片」「內容很少」「每一欄都寫到上限」。
export const STYLES = {
  vertical: {
    template: "food",
    label: "直書",
    blurb: "直排的大標題、印章和木牌菜單，像老屋裡的店。",
    palettes: ["washi", "aizome", "matcha"],
    fonts: "family=Cactus+Classical+Serif&family=Noto+Serif+TC:wght@400;700",
    icons: false,
  },
  night: {
    template: "food",
    label: "夜燈",
    blurb: "深色的底、滿版照片和粗黑的大字，像晚上亮著燈的店。",
    palettes: ["ember", "wine", "pine"],
    fonts: "family=Noto+Serif+TC:wght@500;900",
    icons: false,
  },
  pop: {
    template: "food",
    label: "小報",
    blurb: "鮮豔的色塊、圓圓的大字和貼紙一樣的照片，熱鬧好親近。",
    palettes: ["tomato", "lemon", "mint"],
    fonts: "family=Chiron+GoRound+TC:wght@500;900",
    icons: false,
  },
  ticket: {
    template: "service",
    label: "工單",
    blurb: "像一張填好的工作單：格線、粗黑字、打勾的服務項目。",
    palettes: ["signal", "blueprint", "brick"],
    fonts: "family=Noto+Sans+TC:wght@400;700;900",
    icons: true,
  },
  calm: {
    template: "service",
    label: "晨光",
    blurb: "淺色、留白多、字細細的，照片佔半個畫面。",
    palettes: ["sage", "mist", "lilac"],
    fonts: "family=Chocolate+Classical+Sans",
    icons: false,
  },
  index: {
    template: "portfolio",
    label: "目錄",
    blurb: "名字放到整個畫面那麼大，其他都排成一張清楚的目錄。",
    palettes: ["klein", "vermilion", "noir"],
    fonts: "family=Noto+Sans+TC:wght@400;900",
    icons: false,
  },
  wall: {
    template: "portfolio",
    label: "展牆",
    blurb: "深色的牆、手寫感的楷體，作品裱框掛在牆上。",
    palettes: ["midnight", "moss", "bordeaux"],
    fonts: "family=LXGW+WenKai+TC:wght@400;700",
    icons: false,
  },
};

// brand／on：分頁小圖示與 <meta name="theme-color"> 用的兩個顏色。
export const PALETTES = {
  washi: { label: "紙白配朱紅", brand: "#b3261e", on: "#fbf7ee" },
  aizome: { label: "藍染", brand: "#1b2f4b", on: "#f1f3f4" },
  matcha: { label: "抹茶", brand: "#3a4a2a", on: "#f3f4e6" },
  ember: { label: "炭黑配琥珀", brand: "#14110e", on: "#f0a737" },
  wine: { label: "酒紅", brand: "#2a0f17", on: "#f4a08c" },
  pine: { label: "墨綠", brand: "#0e1c18", on: "#e6c86e" },
  tomato: { label: "番茄紅", brand: "#e2412b", on: "#fff3dc" },
  lemon: { label: "檸檬黃", brand: "#ffd23f", on: "#1b1a3a" },
  mint: { label: "薄荷綠", brand: "#12805f", on: "#fff6e4" },
  signal: { label: "黑配警示黃", brand: "#111111", on: "#ffd400" },
  blueprint: { label: "藍圖", brand: "#123c8c", on: "#ffd84a" },
  brick: { label: "磚橘", brand: "#2a1612", on: "#ff7a4d" },
  sage: { label: "鼠尾草綠", brand: "#5d7358", on: "#f6f5ef" },
  mist: { label: "霧藍", brand: "#446a85", on: "#f3f5f7" },
  lilac: { label: "淡紫", brand: "#7a5a93", on: "#f6f3f7" },
  klein: { label: "白底配寶藍", brand: "#1437ff", on: "#ffffff" },
  vermilion: { label: "米白配朱紅", brand: "#e8371d", on: "#f7f5f0" },
  noir: { label: "黑底", brand: "#0c0c0c", on: "#ff5a36" },
  midnight: { label: "深夜藍", brand: "#131a2a", on: "#e0b04a" },
  moss: { label: "深苔綠", brand: "#1a231e", on: "#e3a27c" },
  bordeaux: { label: "酒紅牆", brand: "#2a1418", on: "#e7c27a" },
};

// 每個配色的品牌色，給 <meta name="theme-color"> 與分頁小圖示用。
export const THEME = Object.fromEntries(Object.entries(PALETTES).map(([name, { brand, on }]) => [name, { brand, on }]));

export const stylesOf = (template) => Object.keys(STYLES).filter((id) => STYLES[id].template === template);

// 沒有寫風格的舊內容（加風格以前存的）用每個版型的第一個。
export const defaultStyle = (template) => stylesOf(template)[0];

// 客戶自己的話裡出現這些字，就選那個風格；同一個版型由上往下，先對到的算。
const CUES = [
  ["night", /酒|夜|居酒屋|燒烤|燒肉|串燒|炭火|工業風|熱炒/],
  ["pop", /親子|小朋友|孩子|可愛|繽紛|早午餐|手搖|甜甜圈|漢堡|鬆餅/],
  ["vertical", /老屋|老宅|日式|和風|職人|古早|傳統|手作/],
  ["calm", /極簡|放鬆|舒壓|療|美髮|美甲|美容|美睫|瑜珈|溫柔|安靜/],
  ["ticket", /專業|工程|維修|水電|施工|安裝|工業/],
  ["wall", /插畫|手繪|畫|繪|書法|陶|藝術|寫作|文字/],
  ["index", /極簡|平面|工程師|建築|攝影|剪輯|程式/],
];

// 字串 → 固定的整數（FNV-1a）。同樣的字永遠得到同樣的結果，不靠亂數。
export function hash(value) {
  let h = 0x811c9dc5;
  for (const unit of String(value)) {
    h ^= unit.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

// 依客戶自己寫的字挑風格與配色：對到提示字就用那個風格，對不到就用那段話算出來的固定數字挑，
// 所以兩家很像的店（都只寫「咖啡店」）也會拿到不一樣的網站，而同一段話每次結果都一樣。
export function pickStyle(template, words) {
  const options = stylesOf(template);
  const cue = CUES.find(([id, pattern]) => options.includes(id) && pattern.test(words));
  const style = cue ? cue[0] : options[hash(words) % options.length];
  const { palettes } = STYLES[style];
  return { style, palette: palettes[hash(`配色${words}`) % palettes.length] };
}
