import { normalize } from "./content.js";

// 把客戶的一兩句話變成整個網站的內容。
//
// 現在只有「模擬」：依關鍵字挑一份事先寫好的範例，用來試畫面與流程，不是真的 AI。
// 正式版會改成呼叫 AI，並要求它遵守 RULES；不管誰寫的，結果都會再經過 normalize()。
export const RULES = [
  "只根據客戶寫的內容發揮，不要編造電話、地址、營業時間、價格、評價、得獎、年資、客戶名單或任何數字。",
  "不要編造店家的規定、承諾或作業流程（例如不限時、賣完為止、事前報價、幾個步驟）。客戶沒說的做法就不要寫。",
  "客戶提過的事實（公休日、服務地區……）放進 info；沒提到的放進 missing，讓客戶自己補。",
  "產品與服務只列客戶提到的項目，可以描述，但不要自己多加品項或規格。",
  "主標題自己斷行，每行不超過 8 個字。用繁體中文，句子短，語氣自然，不要誇大，不要用英文裝飾。",
];

const SAMPLES = [
  {
    match: /咖啡|甜點|餐|吃|飲|茶|麵|烘焙|早午餐|小吃|酒/,
    content: {
      template: "food",
      palette: "forest",
      name: "小巷咖啡",
      tagline: "台南巷子裡的手沖咖啡與手作烘焙",
      hero: {
        eyebrow: "台南 · 巷子裡的咖啡店",
        headline: ["轉進巷子，", "慢慢喝一杯。"],
        lead: "手沖咖啡，配上自己烤的司康和肉桂捲。找一天轉進巷子，來坐一下。",
      },
      features: {
        eyebrow: "這間店",
        title: "只做幾樣，好好做",
        lead: "",
        list: [
          { title: "咖啡是手沖的", text: "一杯一杯沖，喝得到咖啡本來的味道。" },
          { title: "點心自己烤", text: "司康和肉桂捲都是店裡自己烤的，不是外面叫的貨。" },
          { title: "藏在巷子裡", text: "店不在大馬路上，要轉進巷子才找得到。" },
        ],
      },
      items: {
        eyebrow: "品項",
        title: "櫃檯上有什麼",
        lead: "一樣咖啡，兩樣點心。",
        list: [
          { name: "手沖咖啡", icon: "cup", text: "店裡的主角，一杯一杯手沖。", tags: ["咖啡"] },
          { name: "司康", icon: "bun", text: "自己烤的司康，很適合配咖啡。", tags: ["自家烘焙"] },
          { name: "肉桂捲", icon: "swirl", text: "自己烤的肉桂捲，喜歡肉桂香的人會喜歡。", tags: ["自家烘焙"] },
        ],
      },
      story: {
        eyebrow: "關於我們",
        title: "一間開在巷子裡的小店",
        quote: ["一杯咖啡，", "一塊點心，", "一條安靜的巷子。"],
        text: "小巷咖啡開在台南的巷子裡，賣手沖咖啡，還有自己烤的司康和肉桂捲。\n\n東西不多，但每一樣都是我們自己做的。",
      },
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
      hero: {
        eyebrow: "大台北 · 居家清潔",
        headline: ["把家交給我們，", "你去忙你的。"],
        lead: "定期打掃、搬家前後清潔、冷氣清洗，大台北地區都可以找我們。",
      },
      features: { eyebrow: "", title: "", lead: "", list: [] },
      items: {
        eyebrow: "服務項目",
        title: "我們做這三件事",
        lead: "不確定該選哪一種，可以直接問我們。",
        list: [
          { name: "定期打掃", icon: "calendar", text: "固定請我們來打掃，讓家裡平常就維持整潔。", tags: [] },
          { name: "搬家前後清潔", icon: "box", text: "搬進去之前、搬走之後，把空間好好清一次。", tags: [] },
          { name: "冷氣清洗", icon: "snow", text: "冷氣用久了會積灰塵，交給我們清洗。", tags: [] },
        ],
      },
      story: {
        eyebrow: "關於我們",
        title: "關於晨光",
        quote: ["回到家，", "應該是", "放鬆的。"],
        text: "晨光居家清潔在大台北提供居家清潔服務，包含定期打掃、搬家前後清潔與冷氣清洗。\n\n把打掃交給我們，你把時間留給自己和家人。",
      },
      info: [{ label: "服務範圍", value: "大台北地區" }],
      contact: { title: "聯絡我們", text: "告訴我們你想做的項目，我們再跟你說明。" },
      missing: ["服務時間", "收費方式"],
    },
  },
  {
    match: /插畫|作品|接案|攝影|設計師|畫|寫作|譯者|工程師|剪輯|我是/,
    content: {
      template: "portfolio",
      palette: "ink",
      name: "林予安",
      tagline: "接案插畫師｜繪本、品牌插畫、包裝",
      hero: {
        eyebrow: "接案插畫師",
        headline: ["把想說的話，", "畫成一張圖。"],
        lead: "我是林予安，接案插畫師。畫繪本、品牌插畫，也畫包裝。",
      },
      features: { eyebrow: "", title: "", lead: "", list: [] },
      items: {
        eyebrow: "接案項目",
        title: "可以找我畫這些",
        lead: "",
        list: [
          { name: "繪本", icon: "book", text: "替故事畫出角色和畫面。", tags: [] },
          { name: "品牌插畫", icon: "pencil", text: "替品牌畫出屬於自己的圖像。", tags: [] },
          { name: "包裝", icon: "gift", text: "替商品畫包裝上的插畫。", tags: [] },
        ],
      },
      story: {
        eyebrow: "關於我",
        title: "你好，我是予安",
        quote: [],
        text: "我是一個接案的插畫師，畫繪本、品牌插畫，也畫包裝。\n\n如果你有一個故事、一個品牌，或一樣想好好包起來的東西，歡迎找我聊聊。",
      },
      info: [],
      contact: { title: "有案子想聊聊？", text: "跟我說說你的想法。" },
      missing: ["作品圖片", "合作過的案子"],
    },
  },
];

// 沒有對到任何範例時：只用客戶自己寫的字，不多寫任何東西。
function fallback(prompt) {
  const name = prompt.split(/[，,。.！!？?\s]/)[0].slice(0, 16) || "我的網站";
  return {
    template: "service",
    name,
    tagline: "",
    hero: { headline: [name], lead: prompt.slice(0, 90) },
    missing: ["聯絡方式", "服務或產品", "關於你的介紹"],
  };
}

// 回傳 { content, simulated }。simulated 為 true 代表內容來自模擬，不是 AI 依客戶的話寫的。
// contact 是客戶自己填的聯絡方式（可以沒有），原樣放進 info，不經過 AI。
export async function generate(env, { prompt, contact }) {
  const sample = SAMPLES.find(({ match }) => match.test(prompt));
  const content = structuredClone(sample ? sample.content : fallback(prompt));
  if (contact) content.info = [...(content.info ?? []), { label: "聯絡方式", value: contact }];
  else content.missing = ["聯絡方式（電話、LINE 或 IG）", ...(content.missing ?? [])];
  return { content: normalize(content), simulated: true };
}

export const samples = () => SAMPLES.map(({ content }) => normalize(content));
