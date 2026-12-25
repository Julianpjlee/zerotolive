import { scryptSync } from "node:crypto";
import { databaseOptions } from "./db/name.js";

const PARTS = /^mongodb(?:\+srv)?:\/\/([^:@/]+):([^@/]+)@([^/?]+)(?:\/([^?]*))?/;
const MIN_LENGTH = 16;
const MIN_DISTINCT = 10;

let cached;

/**
 * 登入密鑰。有設定 BETTER_AUTH_SECRET 時以它為準。
 *
 * 沒有設定時，從 MONGODB_URI 裡的資料庫密碼推導，部署時就不用另外準備一組密鑰。
 * 這個密碼不存在資料庫裡，所以資料庫內容或備份外流時，別人仍然無法偽造登入狀態；
 * 拿得到連線字串的人本來就能讀寫整個資料庫，因此不會多出新的風險。
 * 密碼太短或太簡單時不推導，改為要求自行設定，避免有人拿自己的登入狀態反推資料庫密碼。
 * 更換資料庫密碼後，所有人都要重新登入。
 */
export function authSecret() {
  const { BETTER_AUTH_SECRET, MONGODB_URI } = process.env;
  if (BETTER_AUTH_SECRET) {
    if (BETTER_AUTH_SECRET.length < 32) throw new Error("BETTER_AUTH_SECRET 至少需要 32 個字元");
    return BETTER_AUTH_SECRET;
  }

  if (cached?.uri === MONGODB_URI) return cached.secret;
  const [, user, encoded, host, name = ""] = PARTS.exec(MONGODB_URI ?? "") ?? [];
  let password = encoded ?? "";
  try {
    password = decodeURIComponent(password);
  } catch {
    // 不是合法的編碼時，直接使用原本的字串。
  }
  if (password.length < MIN_LENGTH || new Set(password).size < MIN_DISTINCT) {
    throw new Error(
      "缺少環境變數 BETTER_AUTH_SECRET。資料庫密碼是自動產生的長隨機字串時可以不填；目前的密碼太短，請自行設定",
    );
  }
  // 不同環境使用不同的資料庫名稱，所以正式環境與預覽版的密鑰也不同。
  const database = databaseOptions(MONGODB_URI).dbName ?? name;
  const salt = `zerotolive:auth:v1|${user}@${host}|${database}`;
  const secret = scryptSync(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex");
  cached = { uri: MONGODB_URI, secret };
  return secret;
}
