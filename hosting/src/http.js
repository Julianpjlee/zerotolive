import { BODY_MAX } from "./limits.js";

// 只收一般表單，而且先看大小再讀，避免被超大的內容拖垮。
export async function readForm(request) {
  if (!/^application\/x-www-form-urlencoded\b/i.test(request.headers.get("content-type") ?? "")) return null;
  if (Number(request.headers.get("content-length") ?? 0) > BODY_MAX) return null;
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > BODY_MAX) return null;
  return new URLSearchParams(new TextDecoder().decode(buffer));
}

// 表單只接受從這個網站自己送出。頁面設了 no-referrer，瀏覽器送來的 Origin 會是 null，
// 所以主要看瀏覽器自己填、網頁改不了的 Sec-Fetch-Site。客戶的網站和這裡同屬一個網域，
// 所以 same-site 也不行，一定要 same-origin。
export function sameOrigin(request, home) {
  const from = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (from && from !== "same-origin" && from !== "none") return false;
  return !origin || origin === "null" || origin === home;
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
