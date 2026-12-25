# ZeroToLive

這個 Repo 放了兩個互相獨立的專案：

| 資料夾 | 是什麼 | 誰會用到 |
| --- | --- | --- |
| [`website/`](website/) | ZeroToLive 網站：介紹、選配、產生給 AI 的指示 | 只有維護者 |
| [`template/`](template/) | 免費網站範本：登入、資料庫、寄信都已接好 | 使用者與 AI 會複製這個資料夾 |

## 界線

- 兩邊各有自己的套件、設定、測試與 AI 規範，互不引用程式碼。
- 請進入各自的資料夾安裝與執行；根目錄不安裝任何套件。
- 網站需要顯示範本的登入、權限層等程式碼，因此保留一份自動產生的副本。修改這些檔案後，執行 `node scripts/sync-guard.mjs`。
- `node scripts/check-boundaries.mjs` 會檢查以上規則，每次推送到 GitHub 也會自動執行。
- 修改付款程式碼（`website/lib/payment-source.js`）後，執行 `node scripts/test-payment.mjs`。它會把程式碼放進範本副本再測試；設定 `TEST_MONGODB_URI` 才會測試訂單。

## 部署網站

在 Vercel 匯入這個 Repo 時，把 Root Directory 設為 `website`。
