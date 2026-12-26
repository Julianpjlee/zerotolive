import { normalize } from "./content.js";
import { readBytes } from "./http.js";
import { inspect, SIDE_MAX, SIDE_MIN } from "./images.js";
import { GALLERY_MAX, PHOTO_BODY_MAX, PHOTO_MAX, PHOTO_SHRINK_OVER, PHOTO_SHRINK_SIDE, PHOTOS_PER_SITE, PHOTOS_TOTAL_MAX } from "./limits.js";
import { liveRow } from "./sites.js";

// 客戶上傳照片：收檔、檢查、存進 D1、發布成新的一版，以及在客戶的網域把照片送出去。
//
// 還沒做（todo）：刪除照片。換掉封面之後，舊的那張還留在資料庫裡（舊版的內容還指著它，之後「回到上一版」要用），
// 也還算在 PHOTOS_PER_SITE 裡，所以一個網站總共只能上傳 PHOTOS_PER_SITE 次。要做刪除時：只刪「沒有任何留著的版本
// 用到」的照片，並記得清掉 Cloudflare 的快取（見 servePhoto）。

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
  dimensions: [400, `照片的寬和高都要在 ${SIDE_MIN} 到 ${SIDE_MAX} 像素之間。`],
  slot: [400, "找不到要放照片的位置，請重新選一次。"],
  gallery: [409, `相簿最多 ${GALLERY_MAX} 張，已經滿了。`],
  full: [409, `這個網站已經上傳了 ${PHOTOS_PER_SITE} 張照片（包含被換掉的），不能再加了。`],
  total: [503, "現在放照片的空間滿了，暫時不能再放照片。"],
  busy: [503, "現在太忙了，請稍後再試一次。"],
};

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

function newPhotoId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function photoCount(env, slug) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM photos WHERE slug = ?").bind(slug).first();
  return row?.count ?? 0;
}

// 存照片並發布成新的一版。三句 SQL 放在同一個交易裡（D1 的 batch），而且條件都寫在 SQL 裡：
// 1. 照片：只有在「公開的還是我剛剛讀到的那一版」「這個網站還沒滿」「全部照片的總量還沒滿」時才寫入。
//    數量是在寫入的同一句裡數的，同時送很多張也不會超過上限。
// 2. 新的一版：只有照片真的寫進去了才新增，版號是目前最大的加一。舊的版本都留著。
// 3. 把公開的版本指到新的那一版，一樣只有照片寫進去了才做。
// 第 1 句沒寫入時，重新讀一次內容再試（別的上傳剛好先發布了）；試幾次都不行就請客戶稍後再試。
// 回傳 { id } 或 { error }。
export async function savePhoto(env, slug, slot, image) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const live = await liveRow(env, slug);
    if (!live) return { error: "slot" };
    const id = newPhotoId();
    const content = placePhoto(live.content, slot, id);
    if (typeof content === "string") return { error: content };
    const usage = await env.DB.prepare(
      "SELECT (SELECT COUNT(*) FROM photos WHERE slug = ?) AS count, (SELECT COALESCE(SUM(size), 0) FROM photos) AS total",
    )
      .bind(slug)
      .first();
    if (usage.count >= PHOTOS_PER_SITE) return { error: "full" };
    if (usage.total + image.bytes.length > PHOTOS_TOTAL_MAX) return { error: "total" };

    const now = Date.now();
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO photos (id, slug, content_type, size, width, height, created_at, bytes)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
         WHERE (SELECT live_version FROM sites WHERE slug = ?2) = ?9
           AND (SELECT COUNT(*) FROM photos WHERE slug = ?2) < ?10
           AND (SELECT COALESCE(SUM(size), 0) FROM photos) + ?4 <= ?11`,
      ).bind(id, slug, image.type, image.bytes.length, image.width, image.height, now, image.bytes, live.version, PHOTOS_PER_SITE, PHOTOS_TOTAL_MAX),
      env.DB.prepare(
        `INSERT INTO site_versions (slug, version, content, created_at)
         SELECT ?1, (SELECT MAX(version) + 1 FROM site_versions WHERE slug = ?1), ?2, ?3
         WHERE EXISTS (SELECT 1 FROM photos WHERE id = ?4 AND slug = ?1)`,
      ).bind(slug, JSON.stringify(content), now, id),
      env.DB.prepare(
        `UPDATE sites SET live_version = (SELECT MAX(version) FROM site_versions WHERE slug = ?1)
         WHERE slug = ?1 AND live_version = ?2 AND EXISTS (SELECT 1 FROM photos WHERE id = ?3 AND slug = ?1)`,
      ).bind(slug, live.version, id),
    ]);
    if (meta.changes === 1) return { id };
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

// 在客戶的網域送出照片：一定同時比對網站名稱，寫別的網站的照片代號也拿不到。
// 照片是客戶給的檔案，所以：類型用我們自己判斷後存下來的、不准瀏覽器自己猜（nosniff）、
// 就算被直接打開也不能執行任何東西（CSP）、別的網站不能拿去用（CORP）。代號不重複使用，可以放心長時間快取。
// Cloudflare 這一層只快取一天（s-maxage）：之後要下架照片時，清掉資料庫後最多一天就會從節點消失，急的話再手動清快取。
export async function servePhoto(request, env, slug, id) {
  const edge = globalThis.caches?.default;
  const url = new URL(request.url);
  const key = new Request(`${url.origin}${url.pathname}`);
  const cached = await edge?.match(key).catch(() => undefined);
  if (cached) return cached;

  const row = await env.DB.prepare("SELECT content_type, bytes FROM photos WHERE id = ? AND slug = ?").bind(id, slug).first();
  if (!row) return null;
  const bytes = row.bytes instanceof ArrayBuffer ? new Uint8Array(row.bytes) : Uint8Array.from(row.bytes);
  const response = new Response(bytes, {
    headers: {
      "content-type": row.content_type,
      "content-length": String(bytes.length),
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
      "cross-origin-resource-policy": "same-origin",
      "content-disposition": "inline",
      "cache-control": "public, max-age=31536000, s-maxage=86400, immutable",
    },
  });
  await edge?.put(key, response.clone()).catch(() => {});
  return response;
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
