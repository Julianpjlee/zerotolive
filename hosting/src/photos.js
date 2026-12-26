import { normalize } from "./content.js";
import { readBytes, readForm } from "./http.js";
import { inspect, PIXELS_MAX, SIDE_MAX, SIDE_MIN } from "./images.js";
import { GALLERY_MAX, PHOTO_BODY_MAX, PHOTO_MAX, PHOTO_SHRINK_OVER, PHOTO_SHRINK_SIDE, PHOTOS_PER_SITE, PHOTOS_SITE_BYTES, PHOTOS_TOTAL_MAX } from "./limits.js";
import { liveRow } from "./sites.js";

// 客戶的照片：收檔、檢查、存進 D1、發布成新的一版；拿掉照片；在客戶的網域把照片送出去。
//
// 規則：資料庫裡只留「現在公開的那一版用得到」的照片。
// - 換掉或拿掉一張照片時，舊的那一筆在同一個交易裡刪除，所以它馬上不再公開，也不再佔張數與空間。
// - 送出照片時（servePhoto）再檢查一次：代號不在公開那一版的內容裡，一律 404。
// - 代價：舊的版本（site_versions 裡留著的）可能指著已經刪掉的照片。這是刻意的取捨——
//   之後做「回到上一版」時，重新發布前要把找不到的照片代號清成空字串（那個位置就是沒有照片），不能把刪掉的照片救回來。

export const PHOTO_ID = /^[0-9a-f]{32}$/;

const megabytes = (bytes) => `${Math.round(bytes / 100_000) / 10} MB`;

export const PHOTO_ERRORS = {
  owner: [403, "這個網站不是在這個瀏覽器建立的，所以不能在這裡放照片。"],
  form: [400, "上傳的格式不對，請從這一頁的表單重新選一張照片。"],
  empty: [400, "請先選一張照片。"],
  big: [413, `照片太大了，最大 ${megabytes(PHOTO_MAX)}。請先縮小再試一次。`],
  type: [415, "這個檔案不是 JPEG、PNG 或 WebP 照片，所以沒有放上去。iPhone 的 HEIC 照片請先轉成 JPEG。"],
  broken: [400, "這張照片的檔案不完整或已經損壞，請換一張，或重新存檔再試一次。"],
  trailing: [400, "這個檔案在照片後面還夾帶了其他資料，為了安全沒有收下。請重新存成一般的 JPEG、PNG 或 WebP 再試一次。"],
  dimensions: [400, `照片的寬和高都要在 ${SIDE_MIN} 到 ${SIDE_MAX} 像素之間，而且總共不超過 ${PIXELS_MAX / 10_000} 萬像素。請先縮小再試一次。`],
  slot: [400, "找不到要放照片的位置，請重新選一次。"],
  gallery: [409, `相簿最多 ${GALLERY_MAX} 張，已經滿了。請先拿掉一張。`],
  full: [409, `這個網站已經放了 ${PHOTOS_PER_SITE} 張照片，不能再加了。請先拿掉一張，或換掉現有的照片。`],
  heavy: [409, `這個網站的照片加起來最多 ${megabytes(PHOTOS_SITE_BYTES)}，再放這一張就超過了。請先把照片縮小，或拿掉一張再試一次。`],
  total: [503, "現在放照片的空間滿了，暫時不能再放照片。"],
  busy: [503, "現在太忙了，請稍後再試一次。"],
  remove: [400, "找不到要拿掉的照片，可能已經拿掉或換過了。請重新整理這一頁再試一次。"],
};

// 內容裡用到的照片（封面、關於、相簿、每個品項），依畫面上的順序。
// 回傳 [{ slot, ref }]：slot 是「拿掉」用的位置（hero、story、gallery-<第幾張>、item-<第幾個品項>，都從 0 開始）。
export function photoSlots(content) {
  const slots = [
    { slot: "hero", ref: content.photos.hero },
    { slot: "story", ref: content.photos.story },
    ...content.photos.gallery.map((ref, index) => ({ slot: `gallery-${index}`, ref })),
    ...content.items.list.map((item, index) => ({ slot: `item-${index}`, ref: item.photo })),
  ];
  return slots.filter(({ ref }) => ref);
}

// 內容裡用到的「上傳的照片」代號（不含示意照片）。
export function uploadIds(content) {
  const ids = photoSlots(content)
    .map(({ ref }) => ref)
    .filter((ref) => ref.startsWith("upload:"))
    .map((ref) => ref.slice(7));
  return [...new Set(ids)];
}

// 把照片放進內容裡的某個位置，回傳整理過的新內容；位置不存在回傳 "slot"，相簿滿了回傳 "gallery"。
// slot：hero（封面）、story（關於區塊）、gallery（相簿，接在最後面）、item-<第幾個品項，從 0 開始>。
export function placePhoto(content, slot, id) {
  if (typeof slot !== "string" || !PHOTO_ID.test(id)) return "slot";
  const ref = `upload:${id}`;
  const next = structuredClone(content);
  const item = /^item-(\d{1,2})$/.exec(slot);
  if (slot === "hero" || slot === "story") next.photos[slot] = ref;
  else if (slot === "gallery") {
    if (next.photos.gallery.length >= GALLERY_MAX) return "gallery";
    next.photos.gallery.push(ref);
  } else if (item && Number(item[1]) < next.items.list.length) next.items.list[Number(item[1])].photo = ref;
  else return "slot";
  return normalize(next) ?? "slot";
}

// 把某個位置的照片拿掉，回傳整理過的新內容；那個位置沒有照片（或不存在）回傳 "remove"。
// slot：hero、story、gallery-<第幾張>、item-<第幾個品項>。示意照片也可以拿掉，拿掉之後不會再自己放回來
// （示意照片只在生成的那一刻放一次）。was：表單送出時那個位置的照片代號；有給就要對得上，
// 免得在舊的分頁按下去、拿掉的卻是後來才放的另一張。
export function removePhoto(content, slot, was = "") {
  if (typeof slot !== "string" || typeof was !== "string") return "remove";
  const next = structuredClone(content);
  const match = /^(gallery|item)-(\d{1,2})$/.exec(slot);
  const index = match ? Number(match[2]) : -1;
  let ref = "";
  if (slot === "hero" || slot === "story") {
    ref = next.photos[slot];
    next.photos[slot] = "";
  } else if (match?.[1] === "gallery" && index < next.photos.gallery.length) {
    [ref] = next.photos.gallery.splice(index, 1);
  } else if (match?.[1] === "item" && index < next.items.list.length) {
    ref = next.items.list[index].photo;
    next.items.list[index].photo = "";
  }
  if (!ref || (was && was !== ref)) return "remove";
  return normalize(next) ?? "remove";
}

function newPhotoId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// 這個網站現在用了幾張、多少位元組（給完成頁顯示）。只算公開那一版用到的。
export async function photoUsage(env, slug, content) {
  const keep = new Set(uploadIds(content));
  const { results } = await env.DB.prepare("SELECT id, size FROM photos WHERE slug = ?").bind(slug).all();
  const used = results.filter((row) => keep.has(row.id));
  return { count: used.length, bytes: used.reduce((sum, row) => sum + row.size, 0) };
}

// 「這個網站、代號在清單裡」的照片。清單用 JSON 陣列傳進去（json_each），一個參數就好。
const KEPT = "slug = ?1 AND id IN (SELECT value FROM json_each(?2))";

// 發布新的一版（?1 網站、?3 新內容、?4 時間、?5 我讀到的公開版本），只有在「公開的還是我剛剛讀到的那一版」時才做。
// guard 是多加的條件（上傳時：照片真的寫進去了）。兩句要放在同一個 batch 裡、照這個順序。
const publish = (env, slug, json, now, version, guard = "", extra = []) => [
  env.DB.prepare(
    `INSERT INTO site_versions (slug, version, content, created_at)
     SELECT ?1, (SELECT MAX(version) + 1 FROM site_versions WHERE slug = ?1), ?2, ?3
     WHERE (SELECT live_version FROM sites WHERE slug = ?1) = ?4${guard}`,
  ).bind(slug, json, now, version, ...extra),
  env.DB.prepare(
    `UPDATE sites SET live_version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1)
     WHERE slug = ?1 AND live_version = ?4${guard}
       AND (SELECT content FROM site_versions WHERE slug = ?1 AND version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1)) = ?2`,
  ).bind(slug, json, now, version, ...extra),
];

// 把公開那一版用不到的照片刪掉。條件寫在 SQL 裡：只有「現在公開的內容就是 json 這一份」時才刪，
// 而 keep 正是從這一份內容算出來的，所以不管前面幾句有沒有成功、有沒有別的請求插進來，都不會刪到還在用的照片。
const sweep = (env, slug, json, keep) =>
  env.DB.prepare(
    `DELETE FROM photos WHERE slug = ?1 AND id NOT IN (SELECT value FROM json_each(?2))
       AND (SELECT v.content FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version WHERE s.slug = ?1) = ?3`,
  ).bind(slug, JSON.stringify(keep), json);

// 存照片並發布成新的一版。四句 SQL 放在同一個交易裡（D1 的 batch），而且條件都寫在 SQL 裡：
// 1. 照片：只有在「公開的還是我剛剛讀到的那一版」「張數還沒滿」「這個網站的總量還沒滿」「全部網站的總量還沒滿」時才寫入。
//    張數與總量只算「新的一版還用得到」的照片（被這一張換掉的不算，因為第 4 句會刪掉它），
//    而且是在寫入的同一句裡算的，同時送很多張也不會超過上限。
// 2. 新的一版：只有照片真的寫進去了才新增，版號是目前最大的加一。舊的版本都留著。
// 3. 把公開的版本指到新的那一版，一樣只有照片寫進去了才做。
// 4. 刪掉新的一版用不到的照片（被換掉的那一張）。
// 第 1 句沒寫入時，重新讀一次內容再試（別的上傳剛好先發布了）；試幾次都不行就請客戶稍後再試。
// 回傳 { id } 或 { error }。
export async function savePhoto(env, slug, slot, image) {
  const size = image.bytes.length;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const live = await liveRow(env, slug);
    if (!live) return { error: "slot" };
    const id = newPhotoId();
    const content = placePhoto(live.content, slot, id);
    if (typeof content === "string") return { error: content };
    // 新的一版用到的照片：留下來的舊照片（others），加上這一張。
    const others = JSON.stringify(uploadIds(content).filter((other) => other !== id));
    const usage = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM photos WHERE ${KEPT}) AS count,
              (SELECT COALESCE(SUM(size), 0) FROM photos WHERE ${KEPT}) AS bytes,
              (SELECT COALESCE(SUM(size), 0) FROM photos) AS total`,
    )
      .bind(slug, others)
      .first();
    if (usage.count >= PHOTOS_PER_SITE) return { error: "full" };
    if (usage.bytes + size > PHOTOS_SITE_BYTES) return { error: "heavy" };
    if (usage.total + size > PHOTOS_TOTAL_MAX) return { error: "total" };

    const now = Date.now();
    const json = JSON.stringify(content);
    const stored = " AND EXISTS (SELECT 1 FROM photos WHERE id = ?5 AND slug = ?1)";
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO photos (id, slug, content_type, size, width, height, created_at, bytes)
         SELECT ?3, ?1, ?4, ?5, ?6, ?7, ?8, ?9
         WHERE (SELECT live_version FROM sites WHERE slug = ?1) = ?10
           AND (SELECT COUNT(*) FROM photos WHERE ${KEPT}) < ?11
           AND (SELECT COALESCE(SUM(size), 0) FROM photos WHERE ${KEPT}) + ?5 <= ?12
           AND (SELECT COALESCE(SUM(size), 0) FROM photos) + ?5 <= ?13`,
      ).bind(slug, others, id, image.type, size, image.width, image.height, now, image.bytes, live.version, PHOTOS_PER_SITE, PHOTOS_SITE_BYTES, PHOTOS_TOTAL_MAX),
      ...publish(env, slug, json, now, live.version, stored, [id]),
      sweep(env, slug, json, uploadIds(content)),
    ]);
    if (meta.changes === 1) return { id };
  }
  return { error: "busy" };
}

// 拿掉一個位置的照片並發布成新的一版；那張照片（如果是上傳的）在同一個交易裡刪除，馬上不再公開。
// 回傳 {} 或 { error }。
export async function dropPhoto(env, slug, slot, was) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const live = await liveRow(env, slug);
    if (!live) return { error: "remove" };
    const content = removePhoto(live.content, slot, was);
    if (typeof content === "string") return { error: content };
    const now = Date.now();
    const json = JSON.stringify(content);
    const [{ meta }] = await env.DB.batch([...publish(env, slug, json, now, live.version), sweep(env, slug, json, uploadIds(content))]);
    if (meta.changes === 1) return {};
  }
  return { error: "busy" };
}

// 收下一張上傳的照片。呼叫前已經確認過來源（sameOrigin）與「這個瀏覽器是建立網站的那一個」（ownsSite）。
// 不管瀏覽器有沒有先縮圖，這裡的檢查與去除附加資料都一樣。回傳 { id } 或 { error }。
export async function receivePhoto(request, env, slug) {
  if (!/^multipart\/form-data\s*;/i.test(request.headers.get("content-type") ?? "")) return { error: "form" };
  // 一定要先講清楚長度，而且不超過上限；讀的時候自己再數一次（見 readBytes）。
  const declared = request.headers.get("content-length") ?? "";
  if (!/^\d{1,9}$/.test(declared)) return { error: "form" };
  if (Number(declared) > PHOTO_BODY_MAX) return { error: "big" };
  const body = await readBytes(request, PHOTO_BODY_MAX);
  if (!body) return { error: "big" };

  // 內容已經在上限以內了，才交給內建的解析器拆開表單。
  let form;
  try {
    form = await new Response(body, { headers: { "content-type": request.headers.get("content-type") } }).formData();
  } catch {
    return { error: "form" };
  }
  const slot = form.get("slot");
  const file = form.get("photo");
  if (typeof slot !== "string" || !/^(hero|story|gallery|item-\d{1,2})$/.test(slot)) return { error: "slot" };
  // 沒選檔案就送出時，瀏覽器送的是一個空的欄位。
  if (file === "") return { error: "empty" };
  if (!file || typeof file === "string") return { error: "form" };
  if (!file.size) return { error: "empty" };

  // 檔名與瀏覽器說的類型都不看，只看檔案本身。
  const image = inspect(new Uint8Array(await file.arrayBuffer()));
  if (!image.ok) return { error: image.reason };
  if (image.bytes.length > PHOTO_MAX) return { error: "big" };
  return savePhoto(env, slug, slot, image);
}

// 收下「拿掉照片」的表單（一般表單，沒有檔案）。呼叫前一樣已經確認過來源與建立者。回傳 {} 或 { error }。
export async function receiveRemoval(request, env, slug) {
  const form = await readForm(request);
  if (!form) return { error: "form" };
  const slot = form.get("slot") ?? "";
  const was = form.get("was") ?? "";
  if (!/^(hero|story|gallery-\d|item-\d{1,2})$/.test(slot)) return { error: "remove" };
  if (was && !/^(stock:[a-z0-9-]{1,40}|upload:[0-9a-f]{32})$/.test(was)) return { error: "remove" };
  return dropPhoto(env, slug, slot, was);
}

// 在客戶的網域送出照片。
// - 只送「現在公開的那一版用到的」照片：先讀公開的內容，代號不在裡面就當作找不到。
//   被換掉、拿掉的照片在資料庫裡也已經刪除，這裡是第二道檢查。
// - 一定同時比對網站名稱，寫別的網站的照片代號也拿不到。
// - 照片是客戶給的檔案，所以：類型用我們自己判斷後存下來的、不准瀏覽器自己猜（nosniff）、
//   就算被直接打開也不能執行任何東西（CSP）、別的網站不能拿去用（CORP）。
// - 快取：瀏覽器最多留一天（沒有 immutable），所以拿掉的照片最多一天後就從訪客的瀏覽器消失。
//   我們自己不把照片放進 Cloudflare 的快取（不用 caches.default）；Worker 產生的回應預設也不會被節點快取，
//   所以拿掉之後，下一個請求就是 404。之後如果要加節點快取，時間不可以超過這裡的 max-age，而且拿掉照片時要清掉。
export const PHOTO_CACHE = "public, max-age=86400";
export async function servePhoto(env, slug, id) {
  const live = await liveRow(env, slug);
  if (!live || !uploadIds(live.content).includes(id)) return null;
  const row = await env.DB.prepare("SELECT content_type, bytes FROM photos WHERE id = ? AND slug = ?").bind(id, slug).first();
  if (!row) return null;
  const bytes = row.bytes instanceof ArrayBuffer ? new Uint8Array(row.bytes) : Uint8Array.from(row.bytes);
  return new Response(bytes, {
    headers: {
      "content-type": row.content_type,
      "content-length": String(bytes.length),
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
      "cross-origin-resource-policy": "same-origin",
      "content-disposition": "inline",
      "cache-control": PHOTO_CACHE,
    },
  });
}

// 完成頁的小腳本（/_z/upload.js，只有後台的網域有，客戶的網站沒有任何腳本）。
// 手機照片通常 3–8 MB，超過上限，而伺服器沒辦法縮圖，所以送出前先在瀏覽器裡縮小：
// 檔案超過 PHOTO_SHRINK_OVER 或長邊超過 PHOTO_SHRINK_SIDE 時，用 canvas 縮到長邊 PHOTO_SHRINK_SIDE 以內、
// 重新存成 JPEG，再換掉表單裡的檔案。任何一步失敗就照原樣送出，由伺服器決定收不收。
// 這只是幫忙：伺服器對每一個上傳的檔案做一樣的檢查，不會因為「瀏覽器處理過」就放鬆。
export const UPLOAD_JS = `(function () {
  "use strict";
  var OVER = ${PHOTO_SHRINK_OVER};
  var SIDE = ${PHOTO_SHRINK_SIDE};
  var LIMIT = ${PHOTO_MAX - 100_000};
  var STEPS = [[SIDE, 0.85], [1600, 0.8], [1200, 0.75]];
  var form = document.querySelector("form[data-photo-form]");
  if (!form || !window.createImageBitmap || !window.DataTransfer || !window.File) return;
  var input = form.querySelector('input[type="file"]');
  var button = form.querySelector('button[type="submit"]');
  var label = button.textContent;
  var sending = false;

  function encode(bitmap, side, quality) {
    var scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    var context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise(function (resolve) {
      canvas.toBlob(resolve, "image/jpeg", quality);
    });
  }

  function shrink(file) {
    return createImageBitmap(file, { imageOrientation: "from-image" }).then(function (bitmap) {
      if (file.size <= OVER && Math.max(bitmap.width, bitmap.height) <= SIDE) return null;
      var step = 0;
      function next() {
        return encode(bitmap, STEPS[step][0], STEPS[step][1]).then(function (blob) {
          step += 1;
          if (blob && blob.type === "image/jpeg" && blob.size <= LIMIT) return blob;
          return step < STEPS.length ? next() : null;
        });
      }
      return next();
    });
  }

  function send() {
    sending = true;
    form.submit();
  }

  form.addEventListener("submit", function (event) {
    var file = input.files && input.files[0];
    if (sending || !file) return;
    event.preventDefault();
    sending = true;
    button.disabled = true;
    button.textContent = "處理中…";
    shrink(file)
      .then(function (blob) {
        if (!blob) return;
        var transfer = new DataTransfer();
        transfer.items.add(new File([blob], "photo.jpg", { type: "image/jpeg" }));
        input.files = transfer.files;
      })
      .catch(function () {})
      .then(send);
  });

  window.addEventListener("pageshow", function () {
    sending = false;
    button.disabled = false;
    button.textContent = label;
  });
})();
`;
