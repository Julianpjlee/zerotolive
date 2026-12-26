export const PROMPT_MAX = 300;
export const BODY_MAX = 16 * 1024;
// 修改網站的表單欄位很多（每個字編碼後最多 12 個位元組，加上欄位名稱），所以上限比一般表單大。
export const EDIT_BODY_MAX = 64 * 1024;
export const CLAIM_DAYS = 365;
export const CONTACT_MAX = 60;
export const EXTRA_MAX = 60;
// 照片。D1 一筆資料最大 2,000,000 位元組，免費的資料庫總共 500 MB，所以上限要守緊：
// - PHOTO_MAX：存進資料庫的一張照片（去掉附加資料之後）最大 1.5 MB。
// - PHOTO_BODY_MAX：上傳的整個請求最大多少（照片本身加上表單的包裝，以及之後會被拿掉的附加資料）。
// - PHOTOS_PER_SITE：一個網站最多存幾張。留著的都算：公開的那一版、上一版、草稿用到的（見 src/versions.js）。
// - PHOTOS_SITE_BYTES：一個網站的照片加起來最多佔多少（6 MB）。和張數一起在寫入的同一句 SQL 裡檢查。
// - PHOTOS_TOTAL_MAX：全部網站的照片加起來最多佔多少，留空間給網站內容本身。滿了就不再收照片。
// - GALLERY_MAX：相簿最多幾張，和 src/content.js 的 photos.gallery 一樣。
export const PHOTO_MAX = 1_500_000;
export const PHOTO_BODY_MAX = PHOTO_MAX + 64 * 1024;
export const PHOTOS_PER_SITE = 12;
export const PHOTOS_SITE_BYTES = 6_000_000;
export const PHOTOS_TOTAL_MAX = 400 * 1000 * 1000;
export const GALLERY_MAX = 6;
// 瀏覽器端的縮圖（/_z/upload.js）：檔案超過 PHOTO_SHRINK_OVER 或長邊超過 PHOTO_SHRINK_SIDE 就先縮小再上傳。
export const PHOTO_SHRINK_OVER = 1_000_000;
export const PHOTO_SHRINK_SIDE = 2000;
// 預覽的網址最多可以用幾個小時。過期後建立者從後台再開一次預覽，會拿到新的網址（見 src/drafts.js）。
export const PREVIEW_HOURS = 48;
// 做完一件事轉回頁面時，那句話的代號放在一個很快就過期的 Cookie 裡（見 src/http.js 的 flashCookie()）。
export const FLASH_SECONDS = 60;
