# ZeroToLive

勾選網站需要的功能，取得免費技術棧的安裝指令、環境變數、部署清單，以及可以直接貼給 AI 的完整指示。純靜態網站，不收集資料，也不提供下載。

## 開發

需要 Node.js 20.19 以上。

```bash
npm ci
npm run dev
npm test
npm run build
```

`npm run build` 會輸出到 `out/`，並產生給 AI 讀的 `llms.txt` 與 `ai/*.txt`；這幾個檔案在 `npm run dev` 時不存在。

## 資料夾

| 位置 | 用途 |
| --- | --- |
| `lib/stack-config.js` | 工具清單、套件白名單、免費額度與範本文字，日常只需要改這裡 |
| `lib/generate.js` | 選取規則與四份產出的組合邏輯 |
| `lib/guard-source.js` | 權限層原始碼，由 `template/` 同步而來 |
| `template/` | 免費網站範本，可獨立執行；使用者與 AI 只會複製這個資料夾 |
| `components/` | 選配區、產出區、複製按鈕、主題切換 |
| `scripts/postbuild.mjs` | 抽出行內腳本與樣式以符合 CSP，並產生 AI 說明檔 |
| `vercel.json` | 安全標頭與部署設定 |

## 上線設定

在 `lib/stack-config.js` 的 `SITE` 填入：

- `url`：網站正式網址
- `repoUrl`：本專案公開後的 GitHub 網址。填入後，兩個官方按鈕會啟用，安裝指令也會改為從 `template/` 開始

## 維護

- 更新額度或套件版本時，一併修改 `SITE.verifiedAt`。
- 修改 `template/lib/db/` 後，執行 `npm run sync:guard`。
