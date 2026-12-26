-- 內容放在 site_versions，每次發布多一筆；sites.live_version 指向目前公開的那一版，
-- 之後做「回到上一版」只要改這個數字。
CREATE TABLE sites (
  slug TEXT PRIMARY KEY,
  live_version INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE site_versions (
  slug TEXT NOT NULL REFERENCES sites (slug),
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  about TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (slug, version)
);
