import { generateWithAI } from "./ai.js";
import { normalize, TEMPLATES } from "./content.js";
import { STOCK } from "./stock.js";

// 把客戶的一兩句話變成整個網站的內容。
//
// 兩條路：
// - 有 Workers AI 的綁定（env.AI）：呼叫 AI（src/ai.js），要求它遵守 RULES，結果再經過「不相信模型」的檢查。
//   AI 失敗或當天額度用完時，只用客戶自己寫的字（fallback()），不會改用範例。
// - 沒有綁定（現在的狀態）：「模擬」，依關鍵字挑一份事先寫好的範例，用來試畫面與流程，不是真的 AI。
// 不管誰寫的，結果都會再經過 normalize()。
export const RULES = [
  "只根據客戶寫的內容發揮，不要編造電話、地址、營業時間、價格、評價、得獎、年資、客戶名單或任何數字。",
  "不要編造店家的規定、承諾或作業流程（例如不限時、賣完為止、事前報價、幾個步驟）。客戶沒說的做法就不要寫。",
  "不要替客戶加形容或感受（安靜、道地、最好喝、客人都喜歡……），也不要寫湊字數的句子。沒有新的事可以說，那一欄就留空。",
  "客戶提過的事實（公休日、服務地區……）放進 info；沒提到的放進 missing，讓客戶自己補。地址、營業時間、聯絡方式只能來自客戶自己填的欄位。",
  "產品與服務只列客戶提到的項目，可以描述，但不要自己多加品項或規格。",
  "同一件事在整頁最多出現兩次。主標題下的引言（hero.lead）與故事（story）不要把品項再列一遍。",
  "品項的說明（text）如果只是把名稱換句話說，就留空；標籤（tags）不要重複品項名稱或已經寫過的事。",
  "小標（eyebrow）不要和它的標題講同一件事，重複就留空。",
  "主標題自己斷行，每行不超過 8 個字。用繁體中文，句子短，語氣自然，不要誇大，不要用英文裝飾。",
];

// 範例也遵守 RULES：每件事最多出現兩次，沒有新的事可以說的欄位就留空。
const SAMPLES = [
  {
    match: /咖啡|甜點|餐|吃|飲|茶|麵|烘焙|早午餐|小吃|酒/,
    content: {
      template: "food",
      palette: "terracotta",
      name: "小巷咖啡",
      tagline: "台南巷子裡的手沖咖啡與自家烘焙",
      hero: { eyebrow: "台南 · 咖啡店", headline: ["轉進巷子，", "慢慢喝一杯。"], lead: "" },
      features: {
        eyebrow: "",
        title: "這是一間怎樣的店",
        lead: "",
        list: [
          { title: "在老屋裡", text: "店開在台南巷子裡的一間老屋，要轉進巷子才找得到。" },
          { title: "豆子自己烘", text: "用的是自己烘的淺焙豆，一杯一杯手沖。" },
          { title: "點心自己烤", text: "司康和肉桂捲都是店裡烤的。" },
        ],
      },
      items: {
        eyebrow: "品項",
        title: "店裡賣什麼",
        lead: "",
        list: [
          { name: "手沖咖啡", icon: "cup", text: "自家烘的淺焙豆。", tags: [] },
          { name: "司康", icon: "bun", text: "每天早上現烤。", tags: [] },
          { name: "肉桂捲", icon: "swirl", text: "只有週末才有。", tags: ["週末限定"] },
        ],
      },
      story: { eyebrow: "", title: "關於我們", quote: ["一杯咖啡，", "一塊點心。"], text: "找一天，來坐一下。" },
      info: [
        { label: "所在地", value: "台南" },
        { label: "公休日", value: "每週一" },
      ],
      contact: { title: "來店資訊", text: "" },
      missing: ["地址", "營業時間", "價格"],
    },
  },
  {
    match: /清潔|打掃|維修|水電|搬家|裝潢|美髮|美甲|按摩|課程|家教|顧問|設計公司|工作室|診所|攝影棚|修/,
    content: {
      template: "service",
      palette: "navy",
      name: "晨光居家清潔",
      tagline: "大台北居家清潔服務",
      hero: { eyebrow: "大台北 · 居家清潔", headline: ["把家交給我們，", "你去忙你的。"], lead: "" },
      features: {
        eyebrow: "",
        title: "我們怎麼做",
        lead: "",
        list: [
          { title: "兩人一組到府", text: "每次都是兩個人一起到你家。" },
          { title: "工具自己帶", text: "打掃工具和清潔劑我們自己帶，你不用準備。" },
          { title: "週一到週六可約", text: "挑你方便的那一天。" },
        ],
      },
      items: {
        eyebrow: "",
        title: "我們做這三件事",
        lead: "",
        list: [
          { name: "定期打掃", icon: "calendar", text: "固定時間到府，讓家裡平常就維持整齊。", tags: [] },
          { name: "搬家前後清潔", icon: "box", text: "搬進去之前、搬走之後，把空間整個清一次。", tags: [] },
          { name: "冷氣清洗", icon: "snow", text: "把冷氣裡積的灰塵清乾淨。", tags: [] },
        ],
      },
      story: {
        eyebrow: "",
        title: "關於晨光",
        quote: ["回到家，", "應該是", "放鬆的。"],
        text: "打掃交給我們，你把時間留給自己和家人。",
      },
      info: [
        { label: "服務範圍", value: "大台北地區" },
        { label: "服務時間", value: "週一到週六" },
      ],
      contact: { title: "聯絡我們", text: "告訴我們你想做哪一項。" },
      missing: ["收費方式"],
    },
  },
  {
    match: /插畫|作品|接案|攝影|設計師|畫|寫作|譯者|工程師|剪輯|我是/,
    content: {
      template: "portfolio",
      palette: "ink",
      name: "林予安",
      tagline: "接案插畫師｜繪本、品牌插畫、包裝",
      hero: { eyebrow: "接案插畫師", headline: ["把想說的話，", "畫成一張圖。"], lead: "你好，我是林予安。" },
      features: {
        eyebrow: "",
        title: "我的畫",
        lead: "",
        list: [
          { title: "水彩和色鉛筆", text: "我習慣用這兩種材料，手繪完成。" },
          { title: "植物和小動物", text: "這是我最喜歡畫的題材。" },
        ],
      },
      items: {
        eyebrow: "接案項目",
        title: "可以找我畫這些",
        lead: "",
        list: [
          { name: "繪本", icon: "book", text: "替故事畫出角色和每一頁的畫面。", tags: [] },
          { name: "品牌插畫", icon: "pencil", text: "替品牌畫一套屬於自己的圖。", tags: [] },
          { name: "包裝", icon: "gift", text: "畫在商品包裝上的插畫。", tags: [] },
        ],
      },
      story: {
        eyebrow: "",
        title: "關於我",
        quote: [],
        text: "一個故事、一個品牌，或一樣想好好包起來的東西，我都想把它畫出來。",
      },
      info: [],
      contact: { title: "有案子想聊聊？", text: "跟我說說你的想法。" },
      missing: ["作品連結", "合作過的案子"],
    },
  },
];

// 依「字」切，不會把表情符號切成一半。
const cut = (value, max) => [...value].slice(0, max).join("");

// 沒有對到任何範例時：只用客戶自己寫的字，不多寫任何東西。聯絡方式由 generate() 統一處理。
export const deriveName = (prompt) => cut(prompt.split(/[，,。.！!？?\s]/)[0], 16) || "我的網站";

export function fallback(prompt) {
  const name = deriveName(prompt);
  return {
    template: "service",
    name,
    tagline: "",
    hero: { headline: [name], lead: cut(prompt, 90) },
    missing: ["服務或產品", "關於你的介紹"],
  };
}

// 地址、時間在網站上的標籤跟著版型走。
const PLACE_LABELS = {
  food: { address: "地址", hours: "營業時間" },
  service: { address: "服務地區", hours: "服務時間" },
  portfolio: { address: "所在地", hours: "方便聯絡的時間" },
};

// 資訊列最多幾列，和 src/content.js 的 normalize() 一樣（測試會對）。
export const INFO_MAX = 6;

// 預設的示意照片：餐飲與服務業放「<版型>-1」當主視覺、「<版型>-2」放在故事旁邊，清單裡有才放。
// 個人作品不放（訪客會以為那是本人的作品）。照片永遠由這裡決定，AI 不能選。
function defaultPhotos(template) {
  if (template === "portfolio") return {};
  const pick = (number) => {
    const id = `${template}-${number}`;
    return Object.hasOwn(STOCK, id) && STOCK[id].templates.includes(template) ? `stock:${id}` : "";
  };
  return { hero: pick(1), story: pick(2) };
}

// 回傳 { content, simulated, source }，AI 那條路另外有 reason（失敗時）與 ai（模型、用量，給評測看）。
// - source："ai" 是 AI 依客戶的話寫的；"sample" 是模擬用的範例；"fallback" 是只用客戶自己寫的字。
// - simulated：不是 AI 寫的都是 true。
// - reason（只有 AI 失敗才有）："quota" 當天免費額度用完、"busy" 暫時沒有容量、"invalid" 模型兩次都沒給出能用的內容、"error" 其他錯誤。
// contact、address、hours 是客戶自己填的（都可以沒有），原樣放進 info，不經過 AI，也絕不由 AI 產生。
export async function generate(env, { prompt, contact = "", address = "", hours = "" }) {
  let content;
  let source;
  let extra = {};
  if (env?.AI) {
    const result = await generateWithAI(env, prompt);
    content = result.content ?? fallback(prompt);
    source = result.content ? "ai" : "fallback";
    extra = { ...(result.content ? {} : { reason: result.reason }), ai: result.meta };
  } else {
    const sample = SAMPLES.find(({ match }) => match.test(prompt));
    content = structuredClone(sample ? sample.content : fallback(prompt));
    source = sample ? "sample" : "fallback";
  }
  let info = [...(content.info ?? [])];
  let missing = [...(content.missing ?? [])];
  const template = Object.hasOwn(TEMPLATES, content.template) ? content.template : "service";
  // 客戶自己填了，就不再放範例（或 AI）寫的地區與時間，免得兩邊對不上。
  const labels = PLACE_LABELS[template];
  // 客戶自己填的三列（地址、時間、聯絡方式）。
  const own = [];
  if (address) {
    info = info.filter((row) => !/所在地|服務範圍|地區|地址/.test(row.label));
    own.push({ label: labels.address, value: address });
    missing = missing.filter((item) => !/地址|地區/.test(item));
  }
  if (hours) {
    info = info.filter((row) => !/時間/.test(row.label));
    own.push({ label: labels.hours, value: hours });
    missing = missing.filter((item) => !/時間/.test(item));
  }
  // AI 自己寫的「缺聯絡方式」不留：有填就不缺，沒填就用下面固定的那一句提醒一次。
  if (source === "ai") missing = missing.filter((item) => !/聯絡|電話/.test(item));
  if (contact) own.push({ label: "聯絡方式", value: contact });
  else missing.unshift("聯絡方式（電話、LINE 或 IG）");
  // 資訊最多 INFO_MAX 列（normalize() 會把多的切掉）。客戶自己填的一定要留著，所以先把範例或 AI 寫的
  // 切到「剩下的列數」，再接上客戶的；順序不變（事實在前、地址與時間、聯絡方式在最後）。
  // 先過一次 normalize()：它會丟掉空的、格式不對的列，切的時候才不會被那些列佔掉位置。
  const kept = normalize({ name: "x", hero: { headline: ["x"] }, info })?.info ?? [];
  info = [...kept.slice(0, Math.max(0, INFO_MAX - own.length)), ...own];
  const photos = defaultPhotos(template);
  return { content: normalize({ ...content, info, missing, photos }), simulated: source !== "ai", source, ...extra };
}

export const samples = () => SAMPLES.map(({ content }) => normalize(content));
