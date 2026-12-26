-- 預覽的網址會過期：preview_at 是這把鑰匙發出來的時間（存檔時，或過期後建立者重新開預覽時）。
-- 超過 PREVIEW_HOURS（src/limits.js）就不再送預覽；建立者從後台再開一次，會換一個 salt、發一把新的鑰匙。
-- updated_at 不跟著動：它是「這份草稿的內容什麼時候存的」，發布與放棄的表單拿它來確認是同一份。
ALTER TABLE drafts ADD COLUMN preview_at INTEGER NOT NULL DEFAULT 0;
