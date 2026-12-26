-- 客戶自己修改網站：草稿、上一版、版本數量的上限。

-- 可以「回到上一版」的那一版。回到上一版只是把 live_version 和 prev_version 對調，所以再按一次就換回來。
-- 一個網站只留公開的那一版與這一版，其餘的在每次發布的同一個 batch 裡刪除（見 src/versions.js）。
ALTER TABLE sites ADD COLUMN prev_version INTEGER;

-- 還沒發布的修改，一個網站最多一份。內容寫入前一定先經過 normalize()（見 src/drafts.js 的 saveDraft()）。
-- base_version：這份修改是照著哪一版改的。發布時公開的那一版要還是它，否則不發布（免得蓋掉中間的變動）。
-- 預覽的網址帶一把鑰匙：由建立者 Cookie 裡的認領密鑰與 salt 算出來（256 位元），這裡只存它的雜湊。
-- 每次存檔都換一個 salt，所以舊的預覽網址跟著失效；發布或放棄時整筆刪除。
CREATE TABLE drafts (
  slug TEXT PRIMARY KEY REFERENCES sites (slug),
  content TEXT NOT NULL,
  base_version INTEGER NOT NULL,
  salt TEXT NOT NULL CHECK (length(salt) = 64),
  token_hash TEXT NOT NULL CHECK (length(token_hash) = 64),
  updated_at INTEGER NOT NULL
);
