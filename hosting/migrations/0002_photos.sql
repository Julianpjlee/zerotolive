-- 客戶上傳的照片，直接放在 D1（一筆最大 2,000,000 位元組，所以一張照片最大 1.5 MB）。
-- 寫入前一定先經過 src/images.js 的 inspect()：確認是 JPEG／PNG／WebP，並拿掉 GPS 等附加資料。
-- id 是 32 個十六進位字元的亂數，不重複使用；讀取時一定同時比對 slug，別的網站拿不到。
-- 一個網站最多幾張、全部最多佔多少空間，在寫入的那一句 SQL 裡一起檢查（見 src/photos.js）。
-- size 放在 bytes 前面並建索引：數張數、算總量時不用讀到照片本身。
CREATE TABLE photos (
  id TEXT PRIMARY KEY CHECK (length(id) = 32 AND id NOT GLOB '*[^0-9a-f]*'),
  slug TEXT NOT NULL REFERENCES sites (slug),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size INTEGER NOT NULL CHECK (size > 0 AND size <= 1500000),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  bytes BLOB NOT NULL CHECK (typeof(bytes) = 'blob' AND length(bytes) = size)
);

CREATE INDEX photos_by_site ON photos (slug, size);
