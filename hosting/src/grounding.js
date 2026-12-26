// 「不相信模型」用的小工具：檢查一段文字裡的事實是不是客戶自己寫過的。
// 這裡只有純函式，不呼叫 AI，也不認得內容的結構；結構在 src/ai.js 的 applyGuards()。
// 原則：寧可多刪。檢查不過的欄位只會被清空或拿掉，不會多出任何東西。

// 比對前的整理：全形轉半形、小寫，並把幾個常見的異體寫法統一（周一／週一、两／兩）。
export const fold = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/周(?=[一二三四五六日末])/g, "週")
    .replace(/两/g, "兩")
    .replace(/〇/g, "零");

// 去掉空白、標點與符號，只留字。「小巷 咖啡」和「小巷咖啡」算同一個。
export const squash = (value) => fold(value).replace(/[\s\p{P}\p{S}]/gu, "");

// 只去掉空白。用在「必須照抄」的地方（資訊列的值）。
export const tight = (value) => fold(value).replace(/\s+/g, "");

// 數字之間的分隔（空白、連字號、括號）拿掉，才比得出 0912-345-678 與 0912345678 是同一串。
const joinDigits = (value) => fold(value).replace(/(?<=\p{Nd})[\s\-–—()]+(?=\p{Nd})/gu, "");

// 把客戶寫的字整理成可以比對的來源。可以給好幾段（介紹、欄位、原本的網站內容）。
export function makeSource(...texts) {
  const text = fold(texts.filter((item) => typeof item === "string").join("\n"));
  return {
    text,
    flat: squash(text),
    tight: tight(text),
    runs: new Set(text.match(/\p{Nd}+/gu) ?? []),
    joined: joinDigits(text),
  };
}

// —— 一律不准出現在文案裡的東西：聯絡方式只能來自客戶填的欄位，不管客戶的介紹裡有沒有寫。——
const URL = /https?:|www\.|[a-z0-9-]+\.(?:com|tw|net|org|io|me|cc|co|shop|app|xyz|info|biz)\b/;
const HANDLE = /@|\b(?:line|ig|instagram|facebook|fb|telegram|wechat|whatsapp)\s*(?:id)?\s*[:：]/;
export function contactLike(value) {
  const text = fold(value);
  if (URL.test(text)) return "網址";
  if (HANDLE.test(text)) return "帳號或 Email";
  if (/\p{Nd}{7,}/u.test(joinDigits(text))) return "電話";
  return "";
}

// —— 中文數字寫成的事實（年資、價格、人數、星期、時間）。——
const NUM = "[零一二兩三四五六七八九十百千萬億]";
// 硬單位：前面是「一」也要查（一年保固、一折）。
const HARD = "週年|個月|小時|分鐘|公里|公尺|公斤|年|元|塊錢|折|歲|月|日|號|樓|坪|倍|成|代|星|屆|期|層";
// 量詞：前面只有「一」的不查（一杯、一個、一家），其他數字要查（三種、兩人）。
const SOFT = "位|家|間|人|名|次|天|點|種|款|項|道|杯|份|件|組|步|張|堂|顆|個|台|碗|盤|片|盒|包|瓶|罐|隻|條|支|本|場|班|趟|塊";
const NUMERAL_FACT = new RegExp(
  [
    `第${NUM}+`,
    `(?:週|星期|禮拜)[一二三四五六日天末]`,
    `${NUM}+(?:多|幾|餘|來)?(?:${HARD})`,
    `${NUM}+(?:多|幾|餘|來)?(?:${SOFT})`,
  ].join("|"),
  "gu",
);
const ONLY_ONE = new RegExp(`^一(?:${SOFT})$`, "u");

// —— 查證不了的說法：評價、得獎、保證、服務方式。客戶自己寫了才可以出現。——
const CLAIM =
  /得獎|獲獎|榮獲|金牌|銀牌|冠軍|第一名|第一品牌|米其林|必比登|認證|合格|專利|獨家|唯一|最好|最棒|最便宜|最大|最專業|最道地|首選|保證|零負評|好評|五星|口碑|人氣|排隊|名店|老字號|老店|祖傳|秘方|獨門|嚴選|頂級|職人|媒體|報導|網友|部落客|官方|授權|指定|政府|銀行|保固|免費|折扣|優惠|特價|買一送一|限量|賣完為止|不限時|外送|外帶|宅配|刷卡|停車|預約|報價|到府/g;

// 回傳這段文字裡「客戶沒寫過」的東西；空陣列代表可以用。
// source 來自 makeSource()。
export function violations(value, source, { allowContact = false } = {}) {
  const found = [];
  if (typeof value !== "string" || !value) return found;
  const text = fold(value);
  if (!allowContact) {
    const kind = contactLike(text);
    if (kind) found.push(`不可以放${kind}`);
  }
  // 阿拉伯數字：整串要在客戶寫的字裡出現過（或是把分隔拿掉後出現過的長數字）。
  // \p{Nd}：別種文字的數字（٠١٢、०१२……）也算，不能用來繞過檢查。
  for (const run of text.match(/\p{Nd}+/gu) ?? []) {
    if (source.runs.has(run)) continue;
    if (run.length >= 6 && source.joined.includes(run)) continue;
    found.push(`數字 ${run}`);
  }
  for (const match of text.match(NUMERAL_FACT) ?? []) {
    if (ONLY_ONE.test(match)) continue;
    if (!source.flat.includes(squash(match))) found.push(`「${match}」`);
  }
  for (const match of text.match(CLAIM) ?? []) {
    if (!source.flat.includes(match)) found.push(`「${match}」`);
  }
  return found;
}

// 整段文字是不是客戶寫過的（去掉空白與標點後比對）。太短的不算，免得一個「的」就過關。
export function grounded(value, source, min = 2) {
  const flat = squash(value);
  return [...flat].length >= min && source.flat.includes(flat);
}

// 品項名稱至少要有連續兩個字是客戶寫過的（「雞排」對得到「賣雞排的」；憑空多出來的「珍珠奶茶」對不到）。
export function sharesWords(value, source) {
  const chars = [...squash(value)];
  if (chars.length === 0) return false;
  if (chars.length === 1) return source.flat.includes(chars[0]);
  for (let index = 0; index + 1 < chars.length; index += 1) {
    if (source.flat.includes(chars[index] + chars[index + 1])) return true;
  }
  return false;
}

// 資訊列的值：用常見的分隔切開後，每一小段都要是客戶寫過的字。
export function literal(value, source) {
  const parts = fold(value)
    .split(/[\s，,、。；;：:／/｜|（）()~～\-–—到至和與及]+/)
    .map(squash)
    .filter(Boolean);
  return parts.length > 0 && parts.every((part) => source.flat.includes(part));
}

// 看起來是地址或時間的值。這兩種只能來自客戶填的欄位。
export const addressLike = (value) => /(?:路|街|大道).{0,8}(?:段|巷|弄|號|樓)|[巷弄]\s*\d|\d+\s*(?:號|樓)/.test(fold(value));
export const hoursLike = (value) => /\d{1,2}\s*[:：點時]\s*\d{0,2}|[上下]午|早上|晚上|中午|凌晨|半夜/.test(fold(value));

// —— 簡體字的粗略檢查（評測用）。只收「繁體中文不會這樣寫」的常見字，不求完整。——
const SIMPLIFIED = new Set(
  "们这个国对说时会为过还发没来经见长开关东车门问间头买卖钱业务产员写画师饭饮馆鸡鱼猪汤饺团购质专简单欢联电话营实顾满热线样统艺术设计摄视频网络装维护课学习练儿宝贝丽华龙凤乐园区际场厅楼层号码订预约击处亿书乡亲仅仪伟伤侧优传价与无从众烧饼条盖鲜虾酱盐酿岁历进选运远达边让认识讲请谢该语读调谁费贵资赠货银铺锅镇闲阳阴陈险随难页顺须颜题风飞养马验鲁鸟麦黄齐龄爱湾岛县总户卫医药疗洁净扫肤体馈赞评奖获荣誉证声听录变应带帮当现观览觉记许论试诚详误谈贴赶轻较输办动劳势协厂厨参双吗响喷围图圆圣块坚坛垫备够奋妇妈娱孙审宾寻导将尔尝岗币帅广库废张弹强归彻态恋悦惊惯愿战戏扩执扰报担择拥挂损换",
);
export function simplifiedChars(value, except = "") {
  const allowed = new Set(except);
  return [...new Set([...String(value ?? "")].filter((char) => SIMPLIFIED.has(char) && !allowed.has(char)))];
}
