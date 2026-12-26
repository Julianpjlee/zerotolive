# ZeroToLive 代管後台規範

客戶填網站名稱和簡介，按「生成」就拿到網址。這是跑在 Cloudflare Workers 上的後台，資料放在 D1。**還在試用階段，沒有上線。**

- 這是獨立專案：不引用 `website/`、`template/` 的任何檔案，也不被它們引用。
- 客戶填的內容一律經過 `src/html.js` 的 `escape()` 才放進 HTML。頁面不放任何腳本，也不要放寬 Content-Security-Policy。
- 客戶只能填內容，不能決定版面、HTML 或網址名稱。
- 客戶的網站都在同一個網域的子網域下，彼此不可信任：不要設定 `Domain=` 的 Cookie，表單只接受 `Sec-Fetch-Site: same-origin`。
- 內容放在 `site_versions`，每次發布新增一筆，不覆蓋舊的；`sites.live_version` 指向公開的那一版。
- 改資料表時新增 `migrations/` 的檔案，不改已經存在的。
- 入口檔 `src/index.js` 只能匯出 Worker 本身，共用常數放別的檔案。
- 完成前執行 `npm test`（會啟動本機的 Workers 執行環境與 D1）與 `npm run build`。
- 必須停下來問使用者：登入 Cloudflare、部署、購買網域、任何會產生費用的動作。

## 上線前還沒做的事

- 防濫用：每個來源與全站的數量上限、驗證碼、不能放網址或冒用品牌的內容規則。
- 檢舉與下架，以及 Cloudflare 要求的「收到檢舉 24 小時內回覆」的聯絡信箱。
- 使用條款與隱私說明。
- 把代管網域登記到 Public Suffix List，讓瀏覽器把每個客戶的子網域當成不同網站。
- 客戶自己的網域（付費版）。
