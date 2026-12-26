import { cookie, hash, newSecret, readCookie } from "./http.js";
import { SESSION_DAYS } from "./limits.js";

// 模擬登入只在本機與測試開啟（啟動時加 AUTH_MODE=mock）。正式設定沒有這個值，
// 正式環境要接 Google 登入後才能登入。
export const isMock = (env) => env.AUTH_MODE === "mock";

export async function currentUser(request, env) {
  const token = readCookie(request, "__Host-session");
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return env.DB.prepare(
    "SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
  )
    .bind(await hash(token), Date.now())
    .first();
}

// 登入成功後呼叫：找到或建立使用者，發一個新的登入憑證。回傳要設定的 Cookie。
export async function signIn(env, { provider, subject, email }) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO users (provider, subject, email, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (provider, subject) DO UPDATE SET email = excluded.email",
  )
    .bind(provider, subject, email, now)
    .run();
  const user = await env.DB.prepare("SELECT id FROM users WHERE provider = ? AND subject = ?").bind(provider, subject).first();
  const token = newSecret();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
    env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(
      await hash(token),
      user.id,
      now + SESSION_DAYS * 86400000,
    ),
  ]);
  return cookie("session", token, SESSION_DAYS);
}

export async function signOut(request, env) {
  const token = readCookie(request, "__Host-session");
  if (/^[0-9a-f]{64}$/.test(token)) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hash(token)).run();
  }
  return cookie("session", "", 0);
}

// 登入後只能回到修改頁或「我的網站」，不接受外部網址。
export function safeNext(value) {
  return /^\/(?:edit\/[a-z0-9-]{1,40}|mine)$/.test(value ?? "") ? value : "/mine";
}
