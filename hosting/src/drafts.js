import { normalize } from "./content.js";
import { hash, hmac, newSecret } from "./http.js";
import { PREVIEW_HOURS } from "./limits.js";
import { uploadIds } from "./photos.js";
import { NO_DRAFT, prune, publish, sweep } from "./versions.js";

// 客戶自己修改網站：草稿 → 預覽 → 發布，以及「回到上一版」。
//
// 一個網站最多三份內容：公開的那一版、上一版、草稿（見 src/versions.js）。
// - 草稿不公開。存檔一律走 saveDraft()：套用修改 → 照片與版型只沿用原本的 → normalize() → 寫進 drafts。
//   表單和之後的對話修改（src/ai.js 的 proposeEdit()）都呼叫它，不要另外寫一條路。
// - 草稿記著自己是照哪一版改的（base_version）。發布時公開的那一版已經不是它，就不發布（stale），
//   不會默默蓋掉中間的變動。草稿開著的時候，照片與「回到上一版」都先擋下來，所以正常操作不會走到這一步。
// - 預覽在客戶的網域、一個猜不到的網址上（規則見 previewToken()）。

const parse = (json) => {
  try {
    return normalize(JSON.parse(json));
  } catch {
    return null;
  }
};

// 這個網站現在的三份內容。沒有這個網站或公開的內容壞了，回傳 null。
// { live: { version, content, at }, prev: { version, content, at } | null, draft: { content, base, salt, tokenHash, at, previewAt, expired, stale } | null }
// draft.expired：預覽的鑰匙發出來超過 PREVIEW_HOURS 了（預覽不再送，建立者要從後台再開一次）。
// prev.content、draft.content 讀出來一樣先經過 normalize()；壞掉的當作沒有。
export async function readState(env, slug) {
  const row = await env.DB.prepare(
    `SELECT s.live_version, s.prev_version, v.content, v.created_at,
            p.content AS prev_content, p.created_at AS prev_at,
            d.content AS draft_content, d.base_version, d.salt, d.token_hash, d.updated_at, d.preview_at
     FROM sites s
     JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version
     LEFT JOIN site_versions p ON p.slug = s.slug AND p.version = s.prev_version AND s.prev_version != s.live_version
     LEFT JOIN drafts d ON d.slug = s.slug
     WHERE s.slug = ?`,
  )
    .bind(slug)
    .first();
  if (!row) return null;
  const content = parse(row.content);
  if (!content) return null;
  const prevContent = row.prev_content ? parse(row.prev_content) : null;
  const draftContent = row.draft_content ? parse(row.draft_content) : null;
  return {
    live: { version: row.live_version, content, at: row.created_at },
    prev: prevContent ? { version: row.prev_version, content: prevContent, at: row.prev_at } : null,
    draft: draftContent
      ? { content: draftContent, base: row.base_version, salt: row.salt, tokenHash: row.token_hash, at: row.updated_at, previewAt: row.preview_at, expired: Date.now() - row.preview_at > PREVIEW_HOURS * 3600 * 1000, stale: row.base_version !== row.live_version }
      : null,
  };
}

// 表單是照著哪一份內容畫出來的。存檔時要和現在的一樣，否則表單上「第幾項」指的已經不是同一項。
export const basisOf = (state) => `${state.live.version}.${state.draft ? state.draft.at : 0}`;

// 預覽網址上的鑰匙：HMAC-SHA256(認領密鑰, "preview:<名稱>:<salt>")，256 位元。
// - 認領密鑰只在建立者的 Cookie 裡（資料庫只有它的雜湊），所以只有建立者算得出來；資料庫外流也算不出來。
// - 資料庫只存鑰匙的雜湊（token_hash）。每次存檔換一個 salt，舊的預覽網址跟著失效；發布或放棄時整筆刪除。
// - 後台每次都能重新算出同一把鑰匙，所以「看預覽」可以是一般的連結，平常不必為了它改資料。
// - 鑰匙發出來超過 PREVIEW_HOURS 就過期（readState() 的 draft.expired）：預覽不再送，renewPreview() 換一把新的。
export const previewToken = (slug, secret, salt) => hmac(secret, `preview:${slug}:${salt}`);

// 預覽過期之後，建立者再開一次預覽：換一個 salt、發一把新的鑰匙，舊的網址不會復活。草稿的內容與 updated_at 都不動。
// draft：readState() 讀到的那一份；只有資料庫裡還是那一份（同一個 salt）才換。回傳新的鑰匙，沒換成就回傳 null。
export async function renewPreview(env, slug, secret, draft) {
  const salt = newSecret();
  const token = await previewToken(slug, secret, salt);
  const { meta } = await env.DB.prepare("UPDATE drafts SET salt = ?3, token_hash = ?4, preview_at = ?5 WHERE slug = ?1 AND salt = ?2")
    .bind(slug, draft.salt, salt, await hash(token), Date.now())
    .run();
  return meta.changes === 1 ? token : null;
}

const object = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

// 把修改疊在原本的內容上：物件一層一層合併，陣列與文字整個換掉。
// __proto__、constructor、prototype 這三個名稱一律跳過（normalize() 本來就不認，這裡只是不讓它們進到合併的結果裡）。
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export function merge(base, change) {
  const result = { ...base };
  for (const [key, value] of Object.entries(object(change))) {
    if (UNSAFE_KEYS.has(key)) continue;
    result[key] = value && typeof value === "object" && !Array.isArray(value) && base[key] && typeof base[key] === "object" && !Array.isArray(base[key]) ? merge(base[key], value) : value;
  }
  return result;
}

// 修改只能改文字與配色。下面這些一律沿用原本的（source），不管送進來的是什麼：
// - 版型：不能換。
// - 封面、故事、相簿的照片：原樣沿用。
// - 品項的照片：只能是原本某個品項的那一張（跟著品項換順序），每一張最多用一次；其餘的清空。
// - 提醒清單（missing）：只能拿掉，不能加。
function guard(candidate, source) {
  const next = { ...object(candidate), template: source.template, photos: source.photos };
  const left = source.items.list.map((item) => item.photo).filter(Boolean);
  const items = object(next.items);
  next.items = {
    ...items,
    list: (Array.isArray(items.list) ? items.list : []).map((item) => {
      const at = left.indexOf(object(item).photo);
      return { ...object(item), photo: at < 0 ? "" : left.splice(at, 1)[0] };
    }),
  };
  const missing = [...source.missing];
  next.missing = (Array.isArray(next.missing) ? next.missing : []).filter((entry) => {
    const at = missing.indexOf(entry);
    if (at >= 0) missing.splice(at, 1);
    return at >= 0;
  });
  return next;
}

// 把一份修改存成草稿。change 是整份內容，或（patch: true）只有要改的那幾個欄位。
// secret：建立者 Cookie 裡的認領密鑰（呼叫前已經用 ownsSite() 確認過），用來算預覽的鑰匙。
// basis：表單畫出來時的 basisOf()；有給就要和現在的一樣。
// 回傳 { content }（草稿存好了）、{ same: true }（和公開的一模一樣，不留草稿）或 { error }：
// missing（沒有這個網站）、stale（草稿過期）、moved（表單是舊的）、required（少了名稱或主標題）、busy。
export async function saveDraft(env, slug, change, { secret, patch = false, basis } = {}) {
  if (!/^[0-9a-f]{64}$/.test(secret ?? "")) return { error: "missing" };
  const state = await readState(env, slug);
  if (!state) return { error: "missing" };
  if (state.draft?.stale) return { error: "stale" };
  if (basis !== undefined && basis !== basisOf(state)) return { error: "moved" };
  const source = state.draft?.content ?? state.live.content;
  const content = normalize(guard(patch ? merge(source, change) : change, source));
  if (!content) return { error: "required" };

  const json = JSON.stringify(content);
  const was = state.draft ? state.draft.at : 0;
  // 「現在的草稿還是我讀到的那一份（或一樣還沒有）」才動手。
  const unchanged = "COALESCE((SELECT updated_at FROM drafts WHERE slug = ?1), 0) = ?2";
  if (json === JSON.stringify(state.live.content)) {
    const [{ meta }] = await env.DB.batch([env.DB.prepare(`DELETE FROM drafts WHERE slug = ?1 AND ${unchanged}`).bind(slug, was), sweep(env, slug)]);
    return state.draft && meta.changes !== 1 ? { error: "busy" } : { same: true };
  }
  const salt = newSecret();
  const tokenHash = await hash(await previewToken(slug, secret, salt));
  const now = Math.max(Date.now(), was + 1);
  const { meta } = await env.DB.prepare(
    `INSERT INTO drafts (slug, content, base_version, salt, token_hash, updated_at, preview_at)
     SELECT ?1, ?3, ?4, ?5, ?6, ?7, ?7
     WHERE (SELECT live_version FROM sites WHERE slug = ?1) = ?4 AND ${unchanged}
     ON CONFLICT (slug) DO UPDATE SET content = excluded.content, base_version = excluded.base_version, salt = excluded.salt, token_hash = excluded.token_hash, updated_at = excluded.updated_at, preview_at = excluded.preview_at`,
  )
    .bind(slug, was, json, state.live.version, salt, tokenHash, now)
    .run();
  return meta.changes === 1 ? { content } : { error: "busy" };
}

// 發布草稿。at：按下「發布」的那一頁看到的草稿時間（drafts.updated_at）；有給就要對得上，
// 免得別的分頁又存了一次、發布出去的不是畫面上那一份。
// 全部在同一個 batch 裡：新的一版 → 公開它（原本公開的變成上一版）→ 刪掉草稿 → 刪掉多出來的版本與照片。
// 回傳 {} 或 { error }：none（沒有草稿）、stale（公開的那一版已經不是草稿照著改的那一版）、moved、busy。
export async function publishDraft(env, slug, { at } = {}) {
  const state = await readState(env, slug);
  if (!state?.draft) return { error: "none" };
  if (state.draft.stale) return { error: "stale" };
  if (at !== undefined && at !== state.draft.at) return { error: "moved" };
  const json = JSON.stringify(state.draft.content);
  const now = Math.max(Date.now(), state.live.at + 1);
  const mine = " AND EXISTS (SELECT 1 FROM drafts WHERE slug = ?1 AND updated_at = ?5 AND base_version = ?4)";
  const [, { meta }] = await env.DB.batch([
    ...publish(env, slug, json, now, state.live.version, mine, [state.draft.at]),
    // 發布成功（公開的就是這一份、上一版就是剛剛那一版）才刪草稿。
    env.DB.prepare(
      `DELETE FROM drafts WHERE slug = ?1 AND updated_at = ?2
         AND (SELECT prev_version FROM sites WHERE slug = ?1) = ?3
         AND (SELECT v.content FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version WHERE s.slug = ?1) = ?4`,
    ).bind(slug, state.draft.at, state.live.version, json),
    prune(env, slug),
    sweep(env, slug),
  ]);
  return meta.changes === 1 ? {} : { error: "busy" };
}

// 放棄草稿。at：按下「放棄」的那一頁看到的草稿時間（drafts.updated_at），要對得上才刪：
// 免得在舊的分頁按下去，丟掉的是後來在別的地方又存過的那一份。
// 回傳 {}（刪掉了）或 { error }：none（沒有草稿）、moved（草稿已經不是那一份）。
export async function discardDraft(env, slug, { at }) {
  const [{ meta }] = await env.DB.batch([env.DB.prepare("DELETE FROM drafts WHERE slug = ?1 AND updated_at = ?2").bind(slug, at), sweep(env, slug)]);
  if (meta.changes === 1) return {};
  const left = await env.DB.prepare("SELECT 1 AS found FROM drafts WHERE slug = ?").bind(slug).first();
  return { error: left ? "moved" : "none" };
}

// 回到上一版：把公開的那一版和上一版對調，所以再按一次就換回來。兩版用到的照片都留著，不會出現破圖。
// live、prev：按下去的那一頁看到的兩個版號；有給就要對得上（連按兩次、或在舊的分頁按，不會又換回去）。
// 回傳 {} 或 { error }：none（沒有上一版）、draft（有草稿，先發布或放棄）、moved、busy。
export async function restorePrevious(env, slug, { live, prev } = {}) {
  const state = await readState(env, slug);
  if (!state?.prev) return { error: "none" };
  if (state.draft) return { error: "draft" };
  if ((live !== undefined && live !== state.live.version) || (prev !== undefined && prev !== state.prev.version)) return { error: "moved" };

  // 正常情況下上一版的照片都還在。萬一少了（資料被別的方式動過），不能讓網站出現破圖：
  // 把找不到的照片清成空字串，當成新的一版發布（那個位置就是沒有照片）。
  const wanted = uploadIds(state.prev.content);
  const { results } = await env.DB.prepare("SELECT id FROM photos WHERE slug = ?1 AND id IN (SELECT value FROM json_each(?2))").bind(slug, JSON.stringify(wanted)).all();
  const found = new Set(results.map((row) => row.id));
  if (wanted.some((id) => !found.has(id))) {
    const gone = (ref) => ref.startsWith("upload:") && !found.has(ref.slice(7));
    const fixed = structuredClone(state.prev.content);
    for (const key of ["hero", "story"]) if (gone(fixed.photos[key])) fixed.photos[key] = "";
    fixed.photos.gallery = fixed.photos.gallery.filter((ref) => !gone(ref));
    for (const item of fixed.items.list) if (gone(item.photo)) item.photo = "";
    const content = normalize(fixed);
    if (!content) return { error: "none" };
    const now = Math.max(Date.now(), state.live.at + 1);
    const [, { meta }] = await env.DB.batch([...publish(env, slug, JSON.stringify(content), now, state.live.version, NO_DRAFT), prune(env, slug), sweep(env, slug)]);
    return meta.changes === 1 ? {} : { error: "busy" };
  }

  const { meta } = await env.DB.prepare(
    `UPDATE sites SET live_version = prev_version, prev_version = live_version
     WHERE slug = ?1 AND live_version = ?2 AND prev_version = ?3${NO_DRAFT}`,
  )
    .bind(slug, state.live.version, state.prev.version)
    .run();
  return meta.changes === 1 ? {} : { error: "busy" };
}
