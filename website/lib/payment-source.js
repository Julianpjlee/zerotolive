// 選用綠界或藍新時，要附給 AI 的付款程式碼。兩家的 lib/payment.js 介面必須相同，其他檔案共用。
// 簽章做法依官方文件：綠界 https://developers.ecpay.com.tw/2902/ ，藍新為線上交易幕前支付（MPG）技術串接手冊。

const SHARED_SETTINGS = `
const setting = (name) => (process.env[name] ?? "").trim();

// 沒有明確設定成 live 時，一律連到測試環境，不會真的收款。
export const isLive = () => setting("PAYMENT_MODE") === "live";

// 打錯字時停用付款，避免以為已經正式收款。
const isModeValid = () => ["", "test", "live"].includes(setting("PAYMENT_MODE"));

function warnTestMode() {
  if (process.env.VERCEL_ENV === "production" && !isLive()) {
    console.warn("正式網站目前使用測試收款（PAYMENT_MODE 不是 live），不會真的收到錢");
  }
}

function siteUrl() {
  const { PAYMENT_SITE_URL, VERCEL_ENV, VERCEL_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  if (PAYMENT_SITE_URL) return new URL(PAYMENT_SITE_URL).origin;
  const host = VERCEL_ENV === "production" ? VERCEL_PROJECT_PRODUCTION_URL : VERCEL_URL;
  // 本機：Next.js 會把實際使用的連接埠放在 PORT，3000 被占用而換埠時，返回網址才不會指錯。
  return host ? "https://" + host : "http://localhost:" + (process.env.PORT || 3000);
}

const sha256 = (text) => createHash("sha256").update(text).digest("hex").toUpperCase();

// 比較時間固定，避免從回應快慢猜出簽章。
function isSame(received, expected) {
  const [a, b] = [Buffer.from(String(received ?? "").toUpperCase()), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}

// 商品名稱只留下文字、數字、空白、句點與連字號，避免特殊符號讓簽章或付款頁出錯。
function cleanText(text) {
  const result = [...text.replace(/[^\\p{L}\\p{N} .-]/gu, " ").trim()].slice(0, 50).join("");
  if (!result) throw new Error("商品名稱必須包含文字或數字");
  return result;
}

const toAmount = (value) => (/^[1-9]\\d{0,9}$/.test(String(value)) ? Number(value) : null);
`;

const ECPAY = `import { createHash, timingSafeEqual } from "node:crypto";

// 綠界全方位金流：建立付款資料，並驗證付款結果通知。
// 官方公開的測試特店與金鑰，任何人都能用來偽造通知，因此不能用在正式收款。
const PUBLIC_TEST_VALUES = [
  "2000132", "3002599", "3002607", "3365120",
  "pwFHCqoQZGmho4w6", "spPjZn66i0OhqJsQ", "oyQPlLVKop9xuwxw", "5294y06JbISpM5x9",
];
${SHARED_SETTINGS}
const settings = () => ({
  merchantId: setting("ECPAY_MERCHANT_ID"),
  hashKey: setting("ECPAY_HASH_KEY"),
  hashIv: setting("ECPAY_HASH_IV"),
});

export function isPaymentEnabled() {
  const { merchantId, hashKey, hashIv } = settings();
  if (!isModeValid() || !merchantId || !hashKey || !hashIv) return false;
  return !isLive() || ![merchantId, hashKey].some((value) => PUBLIC_TEST_VALUES.includes(value));
}

// 綠界的編碼規則與 .NET 相同：空白變成 +，~ 與 ' 也要編碼。
const encode = (text) =>
  encodeURIComponent(text).replace(/%20/g, "+").replace(/~/g, "%7e").replace(/'/g, "%27").toLowerCase();

export function checkMacValue(fields, { hashKey, hashIv } = settings()) {
  const pairs = Object.entries(fields)
    .filter(([name]) => name !== "CheckMacValue")
    .map(([name, value]) => [name.toLowerCase(), name + "=" + value])
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, pair]) => pair);
  return sha256(encode(["HashKey=" + hashKey, ...pairs, "HashIV=" + hashIv].join("&")));
}

// 回傳付款頁網址與表單欄位，由瀏覽器送出。
export function createCheckout({ orderNo, amount, itemName }) {
  warnTestMode();
  const taiwanTime = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  const fields = {
    MerchantID: settings().merchantId,
    MerchantTradeNo: orderNo,
    MerchantTradeDate: taiwanTime.slice(0, 19).replace("T", " ").replaceAll("-", "/"),
    PaymentType: "aio",
    TotalAmount: String(amount),
    TradeDesc: cleanText(itemName),
    ItemName: cleanText(itemName),
    ReturnURL: siteUrl() + "/api/payment",
    ClientBackURL: siteUrl() + "/dashboard",
    ChoosePayment: "Credit",
    EncryptType: "1",
  };
  return {
    action: isLive()
      ? "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5"
      : "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5",
    fields: { ...fields, CheckMacValue: checkMacValue(fields) },
  };
}

// 簽章或特店編號不符時回傳 null。後台的「模擬付款」沒有真的收到錢，正式環境不算付款成功。
export function readNotification(body) {
  if (!isPaymentEnabled()) return null;
  const fields = Object.fromEntries(new URLSearchParams(body));
  if (!isSame(fields.CheckMacValue, checkMacValue(fields))) return null;
  if (fields.MerchantID !== settings().merchantId) return null;
  // 綠界的簽章不分大小寫，也不區分欄位界線，所以檢查串接後的文字，避免標記被藏進其他欄位。
  const text = Object.entries(fields).map(([name, value]) => name + "=" + value).join("&");
  const simulated = /(^|&)simulatepaid=(?!0(&|$))/i.test(text);
  return {
    orderNo: fields.MerchantTradeNo,
    amount: toAmount(fields.TradeAmt),
    tradeNo: fields.TradeNo,
    paid: fields.RtnCode === "1" && !(isLive() && simulated),
  };
}

// 綠界收到這段文字才會停止重送。
export const ACKNOWLEDGE = "1|OK";
`;

const NEWEBPAY = `import { createCipheriv, createDecipheriv, createHash, timingSafeEqual } from "node:crypto";

// 藍新幕前支付（MPG）：建立付款資料，並驗證付款結果通知。
const VERSION = "2.0";
${SHARED_SETTINGS}
const settings = () => ({
  merchantId: setting("NEWEBPAY_MERCHANT_ID"),
  hashKey: setting("NEWEBPAY_HASH_KEY"),
  hashIv: setting("NEWEBPAY_HASH_IV"),
});

export function isPaymentEnabled() {
  const { merchantId, hashKey, hashIv } = settings();
  return isModeValid() && Boolean(merchantId) && hashKey.length === 32 && hashIv.length === 16;
}

export function encryptTradeInfo(fields, { hashKey, hashIv } = settings()) {
  const cipher = createCipheriv("aes-256-cbc", hashKey, hashIv);
  return cipher.update(new URLSearchParams(fields).toString(), "utf8", "hex") + cipher.final("hex");
}

// 藍新的補位長度可能是 16 或 32，超過 Node.js 內建的檢查範圍，所以自行移除。
export function decryptTradeInfo(tradeInfo, { hashKey, hashIv } = settings()) {
  const decipher = createDecipheriv("aes-256-cbc", hashKey, hashIv).setAutoPadding(false);
  const bytes = Buffer.concat([decipher.update(tradeInfo, "hex"), decipher.final()]);
  const padding = bytes.at(-1);
  if (!(padding >= 1 && padding <= 32) || !bytes.subarray(-padding).every((byte) => byte === padding)) {
    throw new Error("藍新資料格式錯誤");
  }
  return bytes.subarray(0, -padding).toString("utf8");
}

export const tradeSha = (tradeInfo, { hashKey, hashIv } = settings()) =>
  sha256("HashKey=" + hashKey + "&" + tradeInfo + "&HashIV=" + hashIv);

// 回傳付款頁網址與表單欄位，由瀏覽器送出。
export function createCheckout({ orderNo, amount, itemName, email = "" }) {
  warnTestMode();
  const { merchantId } = settings();
  const tradeInfo = encryptTradeInfo({
    MerchantID: merchantId,
    RespondType: "JSON",
    TimeStamp: String(Math.floor(Date.now() / 1000)),
    Version: VERSION,
    MerchantOrderNo: orderNo,
    Amt: String(amount),
    ItemDesc: cleanText(itemName),
    Email: email.length <= 50 ? email : "",
    LoginType: "0",
    // 付款頁 15 分鐘後失效，避免之後用舊價格付款。
    TradeLimit: "900",
    CREDIT: "1",
    NotifyURL: siteUrl() + "/api/payment",
    ClientBackURL: siteUrl() + "/dashboard",
  });
  return {
    action: isLive()
      ? "https://core.newebpay.com/MPG/mpg_gateway"
      : "https://ccore.newebpay.com/MPG/mpg_gateway",
    fields: { MerchantID: merchantId, TradeInfo: tradeInfo, TradeSha: tradeSha(tradeInfo), Version: VERSION },
  };
}

// 一定要先驗證 TradeSha 再解密；簽章、格式或商店代號不符時回傳 null。
export function readNotification(body) {
  if (!isPaymentEnabled()) return null;
  const { TradeInfo, TradeSha } = Object.fromEntries(new URLSearchParams(body));
  if (!TradeInfo || !isSame(TradeSha, tradeSha(TradeInfo))) return null;
  try {
    const { Status, Result } = JSON.parse(decryptTradeInfo(TradeInfo));
    if (Result.MerchantID !== settings().merchantId) return null;
    return {
      orderNo: Result.MerchantOrderNo,
      amount: toAmount(Result.Amt),
      tradeNo: String(Result.TradeNo ?? ""),
      paid: Status === "SUCCESS",
    };
  } catch {
    return null;
  }
}

export const ACKNOWLEDGE = "OK";
`;

const PRODUCTS = `// 商品與價格（新台幣整數）只寫在這裡，不接受瀏覽器傳來的金額。
// days：選填，付款後可使用的天數；不填代表買斷。
// 已經有人買過的商品不要刪除，也不要改名稱左邊的代號，否則買過的人會失去權限。停售時加上 hidden: true。
export const PRODUCTS = {
  basic: { name: "基本方案", amount: 100, days: 30 },
};
`;

const ORDER_MODEL = `import { defineModel } from "../guard.js";

// live 區分測試與正式訂單，改成正式收款後，測試訂單不會被當成已付款。
export const Order = defineModel(
  "Order",
  {
    orderNo: { type: String, required: true, unique: true, immutable: true },
    productId: { type: String, required: true, immutable: true },
    // 購買當時的天數；沒有值代表買斷。之後修改商品不會影響舊訂單。
    days: { type: Number, min: 1, immutable: true },
    amount: { type: Number, required: true, min: 1, immutable: true },
    live: { type: Boolean, required: true, immutable: true },
    status: { type: String, enum: ["pending", "paid", "refunded"], default: "pending" },
    tradeNo: { type: String },
    paidAt: { type: Date },
  },
  { verifiedKey: "orderNo" },
);
`;

const ORDERS = `import { randomBytes } from "node:crypto";
import { guard, updateVerified } from "./db/guard.js";
import { Order } from "./db/models/order.js";
import { createCheckout, isLive } from "./payment.js";
import { PRODUCTS } from "./products.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MAX_PENDING_PER_HOUR = 20;
const findProduct = (id) => (typeof id === "string" && Object.hasOwn(PRODUCTS, id) ? PRODUCTS[id] : null);

// 回傳 { checkout } 或 { error }。每次付款都建立新訂單，因為金流不接受重複的訂單編號。
export async function startCheckout(session, productId) {
  const product = findProduct(productId);
  if (!product || product.hidden) throw new Error("沒有這個商品");
  if (!Number.isSafeInteger(product.amount) || product.amount < 1) throw new Error("商品金額必須是正整數");
  const orders = guard(Order, session);
  const owned = await orders.list({ filter: { productId, status: "paid", live: isLive() }, limit: 100 });
  if (owned.some(({ days }) => !days)) return { error: "你已經購買過，不需要再付款" };
  const orderNo = randomBytes(10).toString("hex");
  const checkout = createCheckout({
    orderNo,
    amount: product.amount,
    itemName: product.name,
    email: session.user.email ?? undefined,
  });
  const { _id } = await orders.create({
    orderNo,
    productId,
    days: product.days ?? null,
    amount: product.amount,
    live: isLive(),
  });

  // 避免有人不斷建立訂單，把資料庫塞滿。先新增再檢查，同時送出很多次也擋得住。
  const { items } = await orders.listPage({ filter: { status: "pending" }, limit: MAX_PENDING_PER_HOUR + 1 });
  if (items.length > MAX_PENDING_PER_HOUR && Date.now() - items.at(-1).createdAt.getTime() < HOUR) {
    await orders.remove(_id);
    return { error: "付款嘗試次數過多，請一小時後再試" };
  }
  return { checkout };
}

// 只能傳入 readNotification() 驗證過的結果。訂單編號、金額與環境都相符才會改成已付款。
// 回傳 false 代表找不到相符的訂單，需要人工核對；同一則通知重複送達會回傳 true，但不會重複處理。
export async function settlePayment({ orderNo, amount, tradeNo }) {
  if (!orderNo || !amount || !tradeNo) return false;
  const order = { orderNo, amount, live: isLive() };
  if (await updateVerified(Order, { ...order, status: "pending" }, { status: "paid", tradeNo, paidAt: new Date() })) {
    return true;
  }
  return updateVerified(Order, { ...order, status: "paid", tradeNo }, { status: "paid" });
}

// 付費內容一律用這個函式判斷。有天數的商品會把多次購買的天數接續計算。
export async function hasPurchased(session, productId) {
  if (!findProduct(productId)) return false;
  const orders = await guard(Order, session).list({
    filter: { productId, status: "paid", live: isLive() },
    sort: { paidAt: -1 },
    limit: 100,
  });
  if (orders.some(({ days }) => !days)) return true;
  // 人工補登的訂單可能沒有付款時間，改用建立時間計算。
  const starts = orders.map(({ paidAt, createdAt, days }) => [new Date(paidAt ?? createdAt).getTime(), days]);
  let until = 0;
  for (const [start, days] of starts.sort(([a], [b]) => a - b)) until = Math.max(until, start) + days * DAY;
  return until > Date.now();
}
`;

const ROUTE = `import { settlePayment } from "@/lib/orders";
import { ACKNOWLEDGE, readNotification } from "@/lib/payment";

const MAX_BYTES = 20_000;

// 邊讀邊檢查大小，避免有人送來巨大的內容占滿記憶體。
async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// 金流公司從背景送來的付款結果。沒有登入者，完全以簽章驗證。
export async function POST(request) {
  const body = await readBody(request);
  const notification = body && readNotification(body);
  if (!notification) return new Response("invalid", { status: 400 });

  // 資料庫出錯時會回應 500。綠界會稍後重送；藍新不保證重送，要到後台核對。
  if (notification.paid && !(await settlePayment(notification))) {
    console.error("付款通知與訂單不符，請到金流後台核對：", notification.orderNo);
  }
  return new Response(ACKNOWLEDGE);
}
`;

const ACTION = `"use server";

import { startCheckout } from "@/lib/orders";
import { isPaymentEnabled } from "@/lib/payment";
import { requireSession } from "@/lib/session";

export async function startPayment(productId) {
  const session = await requireSession();
  if (!isPaymentEnabled()) return { error: "付款功能尚未設定完成" };
  try {
    return await startCheckout(session, productId);
  } catch (error) {
    console.error("建立訂單失敗：", error);
    return { error: "目前無法付款，請稍後再試" };
  }
}
`;

const BUTTON = `"use client";

import { useEffect, useState } from "react";
import { startPayment } from "@/app/payment-actions";

// 用法：<PayButton productId="basic" className="...">購買</PayButton>
export function PayButton({ productId, children, className }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  // 從付款頁按上一頁回來時，讓按鈕恢復可用。
  useEffect(() => {
    const reset = () => setPending(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function pay() {
    setPending(true);
    setError("");
    const result = await startPayment(productId).catch(() => null);
    if (!result?.checkout) {
      setError(result?.error ?? "目前無法付款，請稍後再試");
      setPending(false);
      return;
    }
    const form = document.createElement("form");
    form.method = "post";
    form.action = result.checkout.action;
    for (const [name, value] of Object.entries(result.checkout.fields)) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.append(input);
    }
    document.body.append(form);
    form.submit();
  }

  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={pay}>
        {pending ? "前往付款頁…" : children}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
`;

const ECPAY_TESTS = `
const env = {
  ECPAY_MERCHANT_ID: "3002607",
  ECPAY_HASH_KEY: "pwFHCqoQZGmho4w6",
  ECPAY_HASH_IV: "EkRm7iFT261dpevs",
};

function notify({ orderNo, amount, ...overrides }) {
  const fields = {
    MerchantID: process.env.ECPAY_MERCHANT_ID,
    MerchantTradeNo: orderNo,
    StoreID: "",
    RtnCode: "1",
    RtnMsg: "交易成功",
    TradeNo: "2212220000000001",
    TradeAmt: String(amount),
    PaymentType: "Credit_CreditCard",
    SimulatePaid: "0",
    ...overrides,
  };
  return new URLSearchParams({ ...fields, CheckMacValue: payment.checkMacValue(fields) }).toString();
}

const failed = { RtnCode: "10100252" };
const otherMerchant = { MerchantID: "9999999" };
const tamper = (body) => body.replace("TradeAmt=100", "TradeAmt=1");

describe("綠界簽章", () => {
  it("與官方文件的範例相同", () => {
    const fields = {
      ChoosePayment: "ALL",
      EncryptType: "1",
      ItemName: "Apple iphone 15",
      MerchantID: "3002607",
      MerchantTradeDate: "2023/03/12 15:30:23",
      MerchantTradeNo: "ecpay20230312153023",
      PaymentType: "aio",
      ReturnURL: "https://www.ecpay.com.tw/receive.php",
      TotalAmount: "30000",
      TradeDesc: "促銷方案",
    };
    assert.equal(payment.checkMacValue(fields), "6C51C9E6888DE861FD62FB1DD17029FC742634498FD813DC43D4243B5685B840");
  });
  it("正式環境不接受公開的測試特店，也不把模擬付款當成收款", () => {
    process.env.PAYMENT_MODE = "live";
    assert.equal(payment.isPaymentEnabled(), false);
    assert.equal(payment.readNotification(notify({ orderNo: "a1", amount: 100 })), null);
    process.env.ECPAY_MERCHANT_ID = "1234567";
    assert.equal(payment.isPaymentEnabled(), false);
    process.env.ECPAY_HASH_KEY = "privateKey123456";
    assert.equal(payment.readNotification(notify({ orderNo: "a1", amount: 100 })).paid, true);
    assert.equal(payment.readNotification(notify({ orderNo: "a1", amount: 100, SimulatePaid: "1" })).paid, false);
    const renamed = notify({ orderNo: "a1", amount: 100, SimulatePaid: "1" }).replace("SimulatePaid", "simulatepaid");
    assert.notEqual(payment.readNotification(renamed)?.paid, true);
    const signed = new URLSearchParams(notify({ orderNo: "a1", amount: 100, SimulatePaid: "1" }));
    signed.delete("SimulatePaid");
    signed.set("RtnMsg", signed.get("RtnMsg") + "&SimulatePaid=1");
    assert.notEqual(payment.readNotification(signed.toString())?.paid, true);
    for (const key of ["pwFHCqoQZGmho4w6", "spPjZn66i0OhqJsQ", "oyQPlLVKop9xuwxw", "5294y06JbISpM5x9"]) {
      process.env.ECPAY_HASH_KEY = key;
      assert.equal(payment.isPaymentEnabled(), false);
    }
  });
});
`;

const NEWEBPAY_TESTS = `
const env = {
  NEWEBPAY_MERCHANT_ID: "3430112",
  NEWEBPAY_HASH_KEY: "12345678901234567890123456789012",
  NEWEBPAY_HASH_IV: "1234567890123456",
};

function notify({ orderNo, amount, status = "SUCCESS", ...overrides }) {
  const text = JSON.stringify({
    Status: status,
    Message: "測試",
    Result: {
      MerchantID: process.env.NEWEBPAY_MERCHANT_ID,
      Amt: amount,
      TradeNo: "22122200000000001",
      MerchantOrderNo: orderNo,
      ...overrides,
    },
  });
  // 藍新以 32 位元組補位。
  const size = 32 - (Buffer.byteLength(text) % 32);
  const cipher = createCipheriv("aes-256-cbc", env.NEWEBPAY_HASH_KEY, env.NEWEBPAY_HASH_IV).setAutoPadding(false);
  const padded = Buffer.concat([Buffer.from(text), Buffer.alloc(size, size)]);
  const TradeInfo = cipher.update(padded, undefined, "hex") + cipher.final("hex");
  return new URLSearchParams({ Status: status, TradeInfo, TradeSha: payment.tradeSha(TradeInfo) }).toString();
}

const failed = { status: "MPG03009" };
const otherMerchant = { MerchantID: "9999999" };
const tamper = (body) => body.replace(/TradeInfo=(.)/, (_, digit) => "TradeInfo=" + (digit === "0" ? "1" : "0"));

describe("藍新加密與簽章", () => {
  it("與官方手冊的範例相同", () => {
    const fields = {
      MerchantID: "3430112",
      RespondType: "JSON",
      TimeStamp: "1485232229",
      Version: "1.4",
      MerchantOrderNo: "S_1485232229",
      Amt: "40",
      ItemDesc: "UnitTest",
    };
    const tradeInfo =
      "ff91c8aa01379e4de621a44e5f11f72e4d25bdb1a18242db6cef9ef07d80b0165e476fd1d9acaa53170272c82d122961" +
      "e1a0700a7427cfa1cf90db7f6d6593bbc93102a4d4b9b66d9974c13c31a7ab4bba1d4e0790f0cbbbd7ad64c6d3c8012a" +
      "601ceaa808bff70f94a8efa5a4f984b9d41304ffd879612177c622f75f4214fa";
    assert.equal(payment.encryptTradeInfo(fields), tradeInfo);
    assert.equal(payment.decryptTradeInfo(tradeInfo), new URLSearchParams(fields).toString());
    assert.equal(payment.tradeSha(tradeInfo), "EA0A6CC37F40C1EA5692E7CBB8AE097653DF3E91365E6A9CD7E91312413C7BB8");
  });
});
`;

const testFile = (provider) => `${provider.includes("createCipheriv(") ? 'import { createCipheriv } from "node:crypto";\n' : ""}import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { guard } from "../lib/db/guard.js";
import { Order } from "../lib/db/models/order.js";
import { hasPurchased, settlePayment, startCheckout } from "../lib/orders.js";
import * as payment from "../lib/payment.js";
import { PRODUCTS } from "../lib/products.js";

// 只使用公開的測試金鑰，不會連到金流公司，也不會讀取網站的密鑰。
beforeEach(() => {
  Object.assign(process.env, env, { PAYMENT_MODE: "test", PAYMENT_SITE_URL: "https://example.com" });
});
${provider}
describe("付款通知", () => {
  const order = { orderNo: "a1b2c3", amount: 100 };

  it("簽章正確時讀出訂單與金額", () => {
    const result = payment.readNotification(notify(order));
    assert.deepEqual([result.orderNo, result.amount, result.paid], ["a1b2c3", 100, true]);
    assert.ok(result.tradeNo);
  });
  it("付款失敗不算付款", () => {
    assert.equal(payment.readNotification(notify({ ...order, ...failed })).paid, false);
  });
  it("拒絕偽造、竄改、缺少簽章與其他商店的通知", () => {
    const body = notify(order);
    assert.notEqual(tamper(body), body);
    const withoutSignature = body.replace(/(CheckMacValue|TradeSha)=[^&]*/, "$1=");
    for (const forged of ["", "a=1", "%", tamper(body), withoutSignature, notify({ ...order, ...otherMerchant })]) {
      assert.equal(payment.readNotification(forged), null);
    }
  });
  it("沒有設定金鑰時停用付款，也不接受通知", () => {
    const body = notify(order);
    for (const name of Object.keys(env)) process.env[name] = "";
    assert.equal(payment.isPaymentEnabled(), false);
    assert.equal(payment.readNotification(body), null);
  });
  it("PAYMENT_MODE 打錯字時停用付款", () => {
    for (const mode of ["LIVE", "production"]) {
      process.env.PAYMENT_MODE = mode;
      assert.equal(payment.isPaymentEnabled(), false);
    }
    process.env.PAYMENT_MODE = "";
    assert.equal(payment.isPaymentEnabled(), true);
  });
  it("預設連到測試環境，付款網址不同", () => {
    const { action } = payment.createCheckout({ ...order, itemName: "測試 <b>'~&" });
    process.env.PAYMENT_MODE = "live";
    assert.notEqual(action, payment.createCheckout({ ...order, itemName: "測試" }).action);
  });
});

const databaseUri = process.env.TEST_MONGODB_URI;

describe("訂單", { skip: !databaseUri && "沒有設定 TEST_MONGODB_URI" }, () => {
  const buyer = { user: { id: "payment-test-buyer", email: "buyer@example.com" } };
  const other = { user: { id: "payment-test-other" } };
  const productId = Object.keys(PRODUCTS)[0];
  const orders = () => guard(Order, buyer).list();
  const clear = async () => {
    for (const { _id } of await orders()) await guard(Order, buyer).remove(_id);
  };

  before(async () => {
    process.env.MONGODB_URI = databaseUri;
    await clear();
  });
  beforeEach(clear);
  after(async () => {
    await clear();
    await mongoose.disconnect();
  });

  it("付款後只有本人取得權限，重複通知不會重複處理", async () => {
    await startCheckout(buyer, productId);
    const [{ orderNo, amount }] = await orders();
    assert.equal(amount, PRODUCTS[productId].amount);
    assert.equal(await hasPurchased(buyer, productId), false);

    const result = payment.readNotification(notify({ orderNo, amount }));
    assert.deepEqual(await Promise.all([1, 2, 3].map(() => settlePayment(result))), [true, true, true]);
    const [{ paidAt }] = await orders();
    assert.equal(await settlePayment(result), true);
    assert.deepEqual((await orders())[0].paidAt, paidAt);
    assert.equal(await hasPurchased(buyer, productId), true);
    assert.equal(await hasPurchased(other, productId), false);
  });
  it("金額、訂單編號、交易序號或環境不符都不會成立", async () => {
    await startCheckout(buyer, productId);
    const [{ orderNo, amount }] = await orders();
    const good = { orderNo, amount, tradeNo: "t1" };
    for (const bad of [{ amount: amount + 1 }, { amount: null }, { orderNo: "none" }, { orderNo: undefined }, { tradeNo: "" }]) {
      assert.equal(await settlePayment({ ...good, ...bad }), false);
    }
    process.env.PAYMENT_MODE = "live";
    assert.equal(await settlePayment(good), false);
    process.env.PAYMENT_MODE = "test";
    assert.equal((await orders())[0].status, "pending");
    assert.equal(await settlePayment(good), true);
    assert.equal(await settlePayment({ ...good, tradeNo: "t2" }), false);
    process.env.PAYMENT_MODE = "live";
    assert.equal(await hasPurchased(buyer, productId), false);
  });
  it("退款後不會因為重複通知恢復權限", async () => {
    await startCheckout(buyer, productId);
    const [{ _id, orderNo, amount }] = await orders();
    const paid = { orderNo, amount, tradeNo: "t1" };
    await settlePayment(paid);
    await guard(Order, buyer).update(_id, { status: "refunded" });
    assert.equal(await settlePayment(paid), false);
    assert.equal(await hasPurchased(buyer, productId), false);
  });
  it("人工補登的訂單只改狀態也能生效", async () => {
    await startCheckout(buyer, productId);
    const [{ _id }] = await orders();
    await guard(Order, buyer).update(_id, { status: "paid" });
    assert.equal(await hasPurchased(buyer, productId), true);
  });
  it("修改商品天數不影響舊訂單，連續購買會接續計算", async () => {
    const day = 24 * 60 * 60 * 1000;
    const pay = async (daysAgo) => {
      await startCheckout(buyer, "paymentTest");
      const [{ _id }] = await orders();
      await guard(Order, buyer).update(_id, { status: "paid", paidAt: new Date(Date.now() - daysAgo * day) });
    };
    PRODUCTS.paymentTest = { name: "測試月費", amount: 100, days: 30 };
    try {
      await pay(65);
      assert.equal(await hasPurchased(buyer, "paymentTest"), false);
      PRODUCTS.paymentTest.days = undefined;
      assert.equal(await hasPurchased(buyer, "paymentTest"), false);
      PRODUCTS.paymentTest.days = 30;
      await pay(50);
      assert.equal(await hasPurchased(buyer, "paymentTest"), false);
      await pay(40);
      assert.equal(await hasPurchased(buyer, "paymentTest"), true);
      // 月費還沒到期的人，可以改買買斷版。
      PRODUCTS.paymentTest.days = undefined;
      assert.ok((await startCheckout(buyer, "paymentTest")).checkout);
    } finally {
      delete PRODUCTS.paymentTest;
    }
  });
  it("同一人短時間內不能無限建立訂單", async () => {
    for (let i = 0; i < 20; i++) assert.ok((await startCheckout(buyer, productId)).checkout);
    assert.match((await startCheckout(buyer, productId)).error, /次數過多/);
    assert.equal((await orders()).length, 20);
    await clear();
    await Promise.all(Array.from({ length: 60 }, () => startCheckout(buyer, productId)));
    assert.ok((await orders()).length <= 20);
  });
  it("買斷的商品不能重複購買，停售後買過的人仍可使用", async () => {
    PRODUCTS.paymentTest = { name: "測試買斷 1.5", amount: 100 };
    try {
      await startCheckout(buyer, "paymentTest");
      const [{ orderNo, amount }] = await orders();
      await settlePayment({ orderNo, amount, tradeNo: "t1" });
      assert.match((await startCheckout(buyer, "paymentTest")).error, /已經購買過/);
      PRODUCTS.paymentTest.hidden = true;
      assert.equal(await hasPurchased(buyer, "paymentTest"), true);
      await assert.rejects(startCheckout(other, "paymentTest"), /沒有這個商品/);
      PRODUCTS.paymentTest = { name: "改成月費", amount: 100, days: 30 };
      assert.match((await startCheckout(buyer, "paymentTest")).error, /已經購買過/);
    } finally {
      delete PRODUCTS.paymentTest;
    }
  });
  it("不接受清單以外的商品", async () => {
    for (const id of ["none", "__proto__", { $ne: null }, undefined]) {
      await assert.rejects(startCheckout(buyer, id), /沒有這個商品/);
      assert.equal(await hasPurchased(buyer, id), false);
    }
  });
});
`;

const files = (payment, tests) => ({
  "lib/payment.js": payment,
  "lib/products.js": PRODUCTS,
  "lib/db/models/order.js": ORDER_MODEL,
  "lib/orders.js": ORDERS,
  "app/api/payment/route.js": ROUTE,
  "app/payment-actions.js": ACTION,
  "components/pay-button.js": BUTTON,
  "tests/payment.test.js": testFile(tests),
});

export const PAYMENT_SOURCE = {
  ecpay: files(ECPAY, ECPAY_TESTS),
  newebpay: files(NEWEBPAY, NEWEBPAY_TESTS),
};
