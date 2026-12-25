# ZeroToLive 網站

勾選網站需要的功能，取得免費技術棧的安裝指令、環境變數、部署清單，以及可以直接貼給 AI 的完整指示。純靜態網站，不收集資料，也不提供下載。

## 開發

需要 Node.js 22.12 以上。

```bash
npm ci
npm run dev
npm test
npm run build
npm run test:browser   # 先建置，再用 Chromium 檢查；第一次需執行 npx playwright install chromium
```

`npm run build` 會輸出到 `out/`，並產生給 AI 讀的 `llms.txt`、`ai/*.txt` 與 `ai/files/*.txt`；這幾個檔案在 `npm run dev` 時不存在。

## 資料夾

| 位置 | 用途 |
| --- | --- |
| `lib/stack-config.js` | 工具清單、套件白名單、免費額度與範本文字，日常只需要改這裡 |
| `lib/generate.js` | 選取規則與四份產出的組合邏輯 |
| `lib/template-source.js` | 從零建立時要附給 AI 的範本程式碼，自動產生，請勿手動修改 |
| `lib/email-source.js` | 不使用 Resend 時附給 AI 的寄信程式碼 |
| `lib/payment-source.js` | 選用綠界或藍新時附給 AI 的付款程式碼 |
| `components/` | 選配區、產出區、複製按鈕、主題切換 |
| `scripts/postbuild.mjs` | 抽出行內腳本與樣式以符合 CSP，並產生 AI 說明檔 |
| `vercel.json` | 安全標頭與部署設定 |

## 上線設定

在 Vercel 把 Root Directory 設為 `website`，再到 `lib/stack-config.js` 的 `SITE` 填入：

- `url`：網站正式網址
- `repoUrl`：本專案公開後的 GitHub 網址。填入後，兩個官方按鈕會啟用，安裝指令也會改為從範本開始
- `templateRef`：使用者會拿到的範本版本，固定在一個 commit 的完整編號，不要指向 `main`。發佈新版範本時：先合併範本的修改，再把這裡改成合併後 `main` 上的 commit 編號（也可以用不會移動的標籤）。注意：從零建立時附給 AI 的檔案（`lib/template-source.js`、付款程式碼）來自網站部署的 `main`，不受這個設定限制，所以修改範本後要盡快更新編號，兩邊才會一致。「Deploy with Vercel」按鈕也不受這個設定限制：Vercel 只認分支，所以按鈕一律部署 `main` 最新的範本

公開 Repo 前，請先開啟 GitHub 的兩步驟驗證與 `main` 分支保護。

## 維護

- 更新額度或套件版本時，一併修改 `SITE.verifiedAt`。
- 要附給 AI 的範本檔案列在 `stack-config.js` 的 `ATTACHED_FILES`。清單或範本內容有變動時，在專案根目錄執行 `node scripts/sync-guard.mjs`。

第三方素材的授權請見 `THIRD_PARTY_NOTICES.md`。
