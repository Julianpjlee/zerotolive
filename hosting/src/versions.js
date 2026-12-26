// 發布新版本用的 SQL。照片（src/photos.js）與草稿（src/drafts.js）都用這一份，規則才會一致：
// - 一個網站只留三份內容：公開的那一版、可以「回到上一版」的那一版（sites.prev_version）、還沒發布的草稿（drafts）。
//   其餘的版本在每次發布的同一個 batch 裡刪除（PRUNE），版本不會越積越多。
// - 照片留著的條件是「上面三份內容裡有任何一份用到它」，其餘的在同一個 batch 裡刪除（SWEEP）。
//   所以回到上一版、發布草稿都不會出現找不到的照片。公開的網址仍然只送公開那一版用到的（servePhoto()）。

// 發布新的一版（?1 網站、?2 新內容、?3 時間、?4 我讀到的公開版本），只有在「公開的還是我剛剛讀到的那一版」時才做；
// 原本公開的那一版變成「上一版」。guard 是多加的條件（從 ?5 開始，值放在 extra）。
// 兩句要放在同一個 batch 裡、照這個順序，後面接 prune()、sweep()。第二句的 meta.changes 是 1 才算發布成功。
export const publish = (env, slug, json, now, version, guard = "", extra = []) => [
  env.DB.prepare(
    `INSERT INTO site_versions (slug, version, content, created_at)
     SELECT ?1, (SELECT MAX(version) + 1 FROM site_versions WHERE slug = ?1), ?2, ?3
     WHERE (SELECT live_version FROM sites WHERE slug = ?1) = ?4${guard}`,
  ).bind(slug, json, now, version, ...extra),
  env.DB.prepare(
    `UPDATE sites SET prev_version = live_version, live_version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1)
     WHERE slug = ?1 AND live_version = ?4${guard}
       AND (SELECT MAX(version) FROM site_versions WHERE slug = ?1) > ?4
       AND (SELECT content FROM site_versions WHERE slug = ?1 AND version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1)) = ?2
       AND (SELECT created_at FROM site_versions WHERE slug = ?1 AND version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1)) = ?3`,
  ).bind(slug, json, now, version, ...extra),
];

// 草稿開著的時候不直接改公開的那一版（照片、回到上一版），免得草稿發布時蓋掉中間的變動。寫在 SQL 裡，同時送出也擋得住。
export const NO_DRAFT = " AND NOT EXISTS (SELECT 1 FROM drafts WHERE slug = ?1)";

// 只留公開的那一版與上一版。沒有發布成功而多出來的那一筆也會在這裡刪掉。
export const prune = (env, slug) =>
  env.DB.prepare(
    `DELETE FROM site_versions WHERE slug = ?1
       AND version NOT IN (SELECT live_version FROM sites WHERE slug = ?1 UNION ALL SELECT COALESCE(prev_version, live_version) FROM sites WHERE slug = ?1)`,
  ).bind(slug);

// 刪掉三份內容都用不到的照片。「用到」看的是內容裡放照片的位置（封面、故事、相簿、每個品項），
// 文字欄位裡剛好寫著一樣的字不算。條件整個寫在 SQL 裡、看的是刪除當下資料庫裡的內容，
// 所以不管前面幾句有沒有成功、有沒有別的請求插進來，都不會刪到還用得到的照片。
export const sweep = (env, slug) =>
  env.DB.prepare(
    `WITH kept (content) AS (
       SELECT content FROM site_versions WHERE slug = ?1 AND json_valid(content)
         AND version IN (SELECT live_version FROM sites WHERE slug = ?1 UNION ALL SELECT COALESCE(prev_version, live_version) FROM sites WHERE slug = ?1)
       UNION ALL SELECT content FROM drafts WHERE slug = ?1 AND json_valid(content)
     ), refs (ref) AS (
       SELECT json_extract(content, '$.photos.hero') FROM kept
       UNION ALL SELECT json_extract(content, '$.photos.story') FROM kept
       UNION ALL SELECT shot.value FROM kept, json_each(kept.content, '$.photos.gallery') AS shot WHERE shot.type = 'text'
       UNION ALL SELECT json_extract(item.value, '$.photo') FROM kept, json_each(kept.content, '$.items.list') AS item WHERE item.type = 'object'
     )
     DELETE FROM photos WHERE slug = ?1 AND 'upload:' || id NOT IN (SELECT ref FROM refs WHERE typeof(ref) = 'text')`,
  ).bind(slug);
