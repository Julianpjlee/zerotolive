-- 內容放在 site_versions，每次發布多一筆；sites.live_version 指向目前公開的那一版，
-- 之後做「回到上一版」只要再發布舊版的內容。
CREATE TABLE sites (
  slug TEXT PRIMARY KEY,
  live_version INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  -- 建立當下發給那個瀏覽器的認領密鑰（只存雜湊）。之後登入修改時用它證明「網站是我建的」。
  claim_hash TEXT
);

CREATE TABLE site_versions (
  slug TEXT NOT NULL REFERENCES sites (slug),
  version INTEGER NOT NULL,
  -- 整個網站的內容（JSON），格式見 src/content.js。寫入前一定先經過 normalize()。
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (slug, version)
);
