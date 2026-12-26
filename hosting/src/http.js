import { BODY_MAX, FLASH_SECONDS } from "./limits.js";

// 把請求的內容讀成位元組，最多 max 個。大小不能只看 Content-Length：分段上傳（chunked）沒有這個標頭，
// 所以沒寫清楚長度的一律不收（回傳 null）；讀的時候也自己數，超過上限就中斷，不會把整份內容收進記憶體。
export async function readBytes(request, max) {
  const declared = request.headers.get("content-length") ?? "";
  if (!/^\d{1,9}$/.test(declared) || Number(declared) > max) return null;
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// 只收一般表單，長度要先講清楚（規則見 readBytes）。
export async function readForm(request, max = BODY_MAX) {
  if (!/^application\/x-www-form-urlencoded\b/i.test(request.headers.get("content-type") ?? "")) return null;
  const bytes = await readBytes(request, max);
  return bytes && new URLSearchParams(new TextDecoder().decode(bytes));
}

// 表單只接受從這個網站自己送出，沒辦法確認來源的一律拒絕：
// - 有 Sec-Fetch-Site（瀏覽器自己填、網頁改不了）時必須是 same-origin。客戶的網站和這裡同屬一個網域，
//   所以 same-site 不行；none 是使用者直接開網址，送表單不會出現，也不收。
// - 有 Origin 時必須和這個網站完全一樣，「null」不收。
// - 兩個都沒有也不收。
export function sameOrigin(request, home) {
  const from = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (from === null && origin === null) return false;
  if (from !== null && from !== "same-origin") return false;
  return origin === null || origin === home;
}

export function readCookie(request, name) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}

// __Host- 開頭的 Cookie 只屬於這一個網址，客戶的子網域讀不到也蓋不掉。
export function cookie(name, value, days) {
  return `__Host-${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${Math.round(days * 86400)}`;
}

// 做完一件事轉回頁面時，最上面那句話的代號（「發布了」「已經放棄」……）。不放在網址上：
// 網址上的字誰都可以寫（傳一個連結給建立者，就能讓他看到「已經放棄」），Cookie 只有後台自己設得了。
// - 名稱 __Host-flash-<名稱>：只屬於後台這個網址，客戶的子網域讀不到也蓋不掉。HttpOnly、Secure、SameSite=Lax。
// - 值只會是我們自己寫死的代號（呼叫的人給的 codes 清單），讀的時候再對一次清單，其他的當作沒有。
// - 很快過期（FLASH_SECONDS），而且頁面一讀到就清掉（clearFlash()），所以只會顯示一次。
export const flashCookie = (slug, code) => `__Host-flash-${slug}=${code}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${FLASH_SECONDS}`;
export const clearFlash = (slug) => `__Host-flash-${slug}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
export function readFlash(request, slug, codes) {
  const value = readCookie(request, `__Host-flash-${slug}`);
  return codes.includes(value) ? value : "";
}
// 請求帶著那個 Cookie（不管值對不對）就在回應裡清掉它。
export function spendFlash(request, slug, response) {
  if ((request.headers.get("cookie") ?? "").includes(`__Host-flash-${slug}=`)) response.headers.append("set-cookie", clearFlash(slug));
  return response;
}

export function redirect(location, cookies = []) {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return new Response(null, { status: 303, headers });
}

export function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hash(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// HMAC-SHA256(key, message)，十六進位。key 與 message 都是字串。
export async function hmac(key, message) {
  const encoder = new TextEncoder();
  const imported = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", imported, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
