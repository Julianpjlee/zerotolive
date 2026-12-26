import { normalize } from "./content.js";
import { cookie, hash, newSecret } from "./http.js";
import { CLAIM_DAYS } from "./limits.js";

// 去掉容易看錯的字（0/o、1/l/i）。
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const SLUG = /^[a-z0-9-]{1,40}$/;

function newSlug() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `site-${Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("")}`;
}

// 建立網站，同時發一把「認領密鑰」給建立的那個瀏覽器。之後放照片、修改網站時，
// 要拿得出這把密鑰（ownsSite()），光知道網址的人改不了。
export async function createSite(env, content) {
  const now = Date.now();
  const secret = newSecret();
  const claimHash = await hash(secret);
  const json = JSON.stringify(content);
  // 名稱是亂數產生的，撞名機率極低；真的撞到就換一個再試。
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const slug = newSlug();
    // 兩筆一起寫入：撞名時第一筆不會新增，第二筆的條件也就不成立。
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO sites (slug, live_version, created_at, claim_hash) VALUES (?, 1, ?, ?) ON CONFLICT (slug) DO NOTHING",
      ).bind(slug, now, claimHash),
      env.DB.prepare("INSERT INTO site_versions (slug, version, content, created_at) SELECT ?, 1, ?, ? WHERE changes() = 1").bind(
        slug,
        json,
        now,
      ),
    ]);
    if (meta.changes === 1) return { slug, claimCookie: cookie(`claim-${slug}`, secret, CLAIM_DAYS) };
  }
  return null;
}

// 這個瀏覽器是不是建立這個網站的那一個：Cookie 裡的密鑰雜湊後要和資料庫裡的一樣。
export async function ownsSite(env, slug, secret) {
  if (!/^[0-9a-f]{64}$/.test(secret)) return false;
  const row = await env.DB.prepare("SELECT claim_hash FROM sites WHERE slug = ?").bind(slug).first();
  return Boolean(row?.claim_hash) && row.claim_hash === (await hash(secret));
}

// 讀出目前公開的內容與它是第幾版。讀出來再整理一次，資料庫裡即使有舊格式或壞資料也不會直接上畫面。
export async function liveRow(env, slug) {
  const row = await env.DB.prepare(
    "SELECT s.live_version AS version, v.content FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version WHERE s.slug = ?",
  )
    .bind(slug)
    .first();
  if (!row) return null;
  try {
    const content = normalize(JSON.parse(row.content));
    return content && { version: row.version, content };
  } catch {
    return null;
  }
}

export async function liveSite(env, slug) {
  return (await liveRow(env, slug))?.content ?? null;
}
