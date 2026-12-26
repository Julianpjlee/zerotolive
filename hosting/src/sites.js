import { cookie, hash, newSecret, readCookie } from "./http.js";
import { ABOUT_MAX, CLAIM_DAYS, NAME_MAX, VERSIONS_KEPT } from "./limits.js";

// 去掉容易看錯的字（0/o、1/l/i）。
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const SLUG = /^[a-z0-9-]{1,40}$/;

function newSlug() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `site-${Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("")}`;
}

// 去掉控制字元與看不見的排版字元，避免用來偽裝內容。
function clean(value, { multiline = false } = {}) {
  const text = String(value ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "");
  return multiline ? text.replace(/\n{3,}/g, "\n\n").trim() : text.replace(/\s+/g, " ").trim();
}

// 回傳整理過的內容，以及要給客戶看的中文錯誤（沒有錯誤時是空字串）。
export function readContent(data) {
  const name = clean(data.get("name"));
  const about = clean(data.get("about"), { multiline: true });
  let error = "";
  if (!name || !about) error = "網站名稱和簡介都要填。";
  else if ([...name].length > NAME_MAX) error = `網站名稱最多 ${NAME_MAX} 個字，現在是 ${[...name].length} 個字。`;
  else if ([...about].length > ABOUT_MAX) error = `簡介最多 ${ABOUT_MAX} 個字，現在是 ${[...about].length} 個字。`;
  return { name, about, error };
}

const claimName = (slug) => `__Host-claim-${slug}`;

// 建立網站，同時發一把「認領密鑰」給建立的那個瀏覽器。之後第一次登入修改時，
// 要拿得出這把密鑰才能把網站綁到自己的帳號，光知道網址的人搶不走。
export async function createSite(env, { name, about }) {
  const now = Date.now();
  const secret = newSecret();
  const claimHash = await hash(secret);
  // 名稱是亂數產生的，撞名機率極低；真的撞到就換一個再試。
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const slug = newSlug();
    // 兩筆一起寫入：撞名時第一筆不會新增，第二筆的條件也就不成立。
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO sites (slug, live_version, created_at, claim_hash) VALUES (?, 1, ?, ?) ON CONFLICT (slug) DO NOTHING",
      ).bind(slug, now, claimHash),
      env.DB.prepare(
        "INSERT INTO site_versions (slug, version, name, about, created_at) SELECT ?, 1, ?, ?, ? WHERE changes() = 1",
      ).bind(slug, name, about, now),
    ]);
    if (meta.changes === 1) return { slug, claimCookie: cookie(`claim-${slug}`, secret, CLAIM_DAYS) };
  }
  return null;
}

export function liveSite(env, slug) {
  return env.DB.prepare(
    "SELECT v.name, v.about FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version WHERE s.slug = ?",
  )
    .bind(slug)
    .first();
}

// 修改頁需要的資料。只有擁有者拿得到；還沒人綁定時，拿得出認領密鑰的登入者會在這裡成為擁有者。
// 回傳 null 代表沒有權限（或網站不存在，兩者對外不區分）。
export async function ownedSite(request, env, slug, user) {
  const secret = readCookie(request, claimName(slug));
  if (/^[0-9a-f]{64}$/.test(secret)) {
    // 條件寫在同一句裡，兩個人同時認領也只會有一個成功。
    await env.DB.prepare("UPDATE sites SET owner_id = ?, claim_hash = NULL WHERE slug = ? AND owner_id IS NULL AND claim_hash = ?")
      .bind(user.id, slug, await hash(secret))
      .run();
  }
  return env.DB.prepare(
    `SELECT s.slug, s.live_version, s.draft_name, s.draft_about, v.name, v.about,
       (SELECT COUNT(*) FROM site_versions WHERE slug = s.slug AND version < s.live_version) AS older
     FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version
     WHERE s.slug = ? AND s.owner_id = ?`,
  )
    .bind(slug, user.id)
    .first();
}

export function mySites(env, user) {
  return env.DB.prepare(
    "SELECT s.slug, v.name FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version WHERE s.owner_id = ? ORDER BY s.created_at DESC LIMIT 100",
  )
    .bind(user.id)
    .all()
    .then(({ results }) => results);
}

export async function saveDraft(env, slug, user, { name, about }) {
  const { meta } = await env.DB.prepare("UPDATE sites SET draft_name = ?, draft_about = ? WHERE slug = ? AND owner_id = ?")
    .bind(name, about, slug, user.id)
    .run();
  return meta.changes === 1;
}

const NEXT = "(SELECT MAX(version) + 1 FROM site_versions WHERE slug = ?1)";
const PRUNE = `DELETE FROM site_versions WHERE slug = ?1 AND version <= (SELECT MAX(version) FROM site_versions WHERE slug = ?1) - ${VERSIONS_KEPT}`;

// 把預覽過的內容變成新的一版並公開。舊版留著，不覆蓋。
export async function publish(env, slug, user) {
  const now = Date.now();
  const [{ meta }] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO site_versions (slug, version, name, about, created_at)
       SELECT slug, ${NEXT}, draft_name, draft_about, ?3 FROM sites WHERE slug = ?1 AND owner_id = ?2 AND draft_name IS NOT NULL`,
    ).bind(slug, user.id, now),
    env.DB.prepare(
      `UPDATE sites SET live_version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1), draft_name = NULL, draft_about = NULL
       WHERE slug = ?1 AND owner_id = ?2 AND draft_name IS NOT NULL`,
    ).bind(slug, user.id),
    env.DB.prepare(PRUNE).bind(slug),
  ]);
  return meta.changes === 1;
}

// 回到上一版：把上一版的內容再發布成新的一版。這樣再按一次，就會回到剛才那一版。
export async function restore(env, slug, user) {
  const now = Date.now();
  const [{ meta }] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO site_versions (slug, version, name, about, created_at)
       SELECT v.slug, ${NEXT}, v.name, v.about, ?3 FROM sites s JOIN site_versions v ON v.slug = s.slug
       WHERE s.slug = ?1 AND s.owner_id = ?2
         AND v.version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1 AND version < s.live_version)`,
    ).bind(slug, user.id, now),
    env.DB.prepare(
      `UPDATE sites SET live_version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1)
       WHERE slug = ?1 AND owner_id = ?2 AND changes() = 1`,
    ).bind(slug, user.id),
    env.DB.prepare(PRUNE).bind(slug),
  ]);
  return meta.changes === 1;
}
