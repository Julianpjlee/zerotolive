import { normalize } from "./content.js";

// 把客戶的一兩句話變成整個網站的內容。
//
// 現在只有「模擬」：依關鍵字挑一份事先寫好的範例，用來試畫面與流程，不是真的 AI。
// 正式版會改成呼叫 AI，並要求它遵守 RULES；不管誰寫的，結果都會再經過 normalize()。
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
function fallback(prompt) {
  const name = cut(prompt.split(/[，,。.！!？?\s]/)[0], 16) || "我的網站";
  return {
    template: "service",
    name,
    tagline: "",
    hero: { headline: [name], lead: cut(prompt, 90) },
    missing: ["服務或產品", "關於你的介紹"],
  };
}

// 回傳 { content, simulated }。simulated 為 true 代表內容來自模擬，不是 AI 依客戶的話寫的。
// contact、address、hours 是客戶自己填的（都可以沒有），原樣放進 info，不經過 AI，也絕不由 AI 產生。
const PLACE_LABELS = {
  food: { address: "地址", hours: "營業時間" },
  service: { address: "服務地區", hours: "服務時間" },
  portfolio: { address: "所在地", hours: "方便聯絡的時間" },
};

export async function generate(env, { prompt, contact = "", address = "", hours = "" }) {
  const sample = SAMPLES.find(({ match }) => match.test(prompt));
  const content = structuredClone(sample ? sample.content : fallback(prompt));
  let info = [...(content.info ?? [])];
  let missing = [...(content.missing ?? [])];
  // 客戶自己填了，就不再放範例裡寫的地區與時間，免得兩邊對不上。
  const labels = PLACE_LABELS[content.template] ?? PLACE_LABELS.service;
  if (address) {
    info = info.filter((row) => !/所在地|服務範圍|地區|地址/.test(row.label));
    info.push({ label: labels.address, value: address });
    missing = missing.filter((item) => !/地址|地區/.test(item));
  }
  if (hours) {
    info = info.filter((row) => !/時間/.test(row.label));
    info.push({ label: labels.hours, value: hours });
    missing = missing.filter((item) => !/時間/.test(item));
  }
  if (contact) info.push({ label: "聯絡方式", value: contact });
  else missing.unshift("聯絡方式（電話、LINE 或 IG）");
  return { content: normalize({ ...content, info, missing }), simulated: true };
}

export const samples = () => SAMPLES.map(({ content }) => normalize(content));
