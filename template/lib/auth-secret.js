import { scryptSync } from "node:crypto";
import { databaseOptions } from "./db/name.js";

// 密碼裡若有沒編碼的 @，以最後一個 @ 為界。
const PARTS = /^mongodb(?:\+srv)?:\/\/([^:@/]+):([^/]+)@([^/?@]+)(?:\/([^?]*))?/;
// Vercel 建立資料庫時使用的帳號名稱，密碼由機器產生。
const VERCEL_USER = /^Vercel-Admin-/;
const MIN_LENGTH = 16;
const MIN_DISTINCT = 10;

let cached;

// 登入密鑰是否可用。用來決定要不要帶站長去補設定，不會回傳密鑰。
export function hasAuthSecret() {
  try {
    return Boolean(authSecret());
  } catch {
    return false;
  }
}

/**
 * 登入密鑰。有設定 BETTER_AUTH_SECRET 時以它為準。
 *
 * 沒有設定、而且資料庫是由 Vercel 建立時，從 MONGODB_URI 裡的資料庫密碼推導，部署時就不用另外準備一組密鑰。
 * 這個密碼由機器產生，也不存在資料庫裡，所以資料庫內容或備份外流時，別人仍然無法偽造登入狀態。
 * 注意：拿到連線字串的人可以算出這把密鑰，所以連線字串要和密鑰一樣小心保管。
 * 自己建立的資料庫（密碼可能是人想出來的）不推導，必須自行設定，
 * 否則有人可以拿自己的登入狀態離線猜出資料庫密碼。更換資料庫密碼後，所有人都要重新登入。
 */
export function authSecret() {
  const { BETTER_AUTH_SECRET, MONGODB_URI } = process.env;
  if (BETTER_AUTH_SECRET) {
    if (BETTER_AUTH_SECRET.length < 32) throw new Error("BETTER_AUTH_SECRET 至少需要 32 個字元");
    return BETTER_AUTH_SECRET;
  }

  const [, user, encoded, host, name = ""] = PARTS.exec(MONGODB_URI ?? "") ?? [];
  let password = encoded ?? "";
  try {
    password = decodeURIComponent(password);
  } catch {
    // 不是合法的編碼時，直接使用原本的字串。
  }
  const generated = VERCEL_USER.test(user ?? "") && password.length >= MIN_LENGTH && new Set(password).size >= MIN_DISTINCT;
  if (!generated) {
    throw new Error("缺少環境變數 BETTER_AUTH_SECRET。只有由 Vercel 建立的資料庫可以不填，其他情況請自行設定");
  }
  // 不同環境使用不同的資料庫名稱，所以正式環境與預覽版的密鑰也不同。
  const database = databaseOptions(MONGODB_URI).dbName ?? name;
  const salt = `zerotolive:auth:v1|${user}@${host}|${database}`;
  const key = `${MONGODB_URI}|${database}`;
  if (cached?.key === key) return cached.secret;
  const secret = scryptSync(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex");
  cached = { key, secret };
  return secret;
}
