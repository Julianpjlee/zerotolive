-- 修改網站要先登入。users 以登入服務給的固定編號辨認，不用信箱（信箱可能換人用）。
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (provider, subject)
);

-- 只存登入憑證的雜湊，資料庫外流也不能拿來登入。
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id),
  expires_at INTEGER NOT NULL
);

-- owner_id：綁定後的擁有者。claim_hash：建立當下發給那個瀏覽器的認領密鑰（雜湊），綁定後清掉。
-- draft_*：預覽中、還沒發布的內容。
ALTER TABLE sites ADD COLUMN owner_id INTEGER REFERENCES users (id);
ALTER TABLE sites ADD COLUMN claim_hash TEXT;
ALTER TABLE sites ADD COLUMN draft_name TEXT;
ALTER TABLE sites ADD COLUMN draft_about TEXT;
CREATE INDEX sites_owner ON sites (owner_id);
