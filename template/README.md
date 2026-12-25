# ZeroToLive 範本

免費的 Next.js SaaS 起始範本。登入、信箱驗證、密碼重設與資料權限都已接好，介面為繁體中文。

## 內含功能

- 信箱註冊（由信箱主人點信中連結設定密碼）、忘記密碼，以及選用的 Google 登入（Better Auth）
- MongoDB 資料庫與統一權限層：使用者只能讀寫自己的資料，繞過權限層會直接拋錯
- Resend 寄信；本機沒有金鑰時，信件會印在終端機
- shadcn/ui 元件、深色模式、安全標頭
- 給 AI 工具讀的 `AGENTS.md`

## 本機啟動

需要 Node.js 22.12 以上，以及 MongoDB Atlas 免費叢集（本機 MongoDB 必須以 replica set 啟動）。

```bash
npm ci
cp .env.example .env.local
npm run dev
```

在 `.env.local` 填入 `MONGODB_URI` 與 `BETTER_AUTH_SECRET`，再開啟終端機顯示的網址。

註冊信會印在終端機。`npm run build` 加 `npm start` 屬於正式模式，沒有設定 Resend 時註冊頁會停用。

## 部署到 Vercel

1. 在 Vercel 匯入這個 Repo。
2. 依 `.env.example` 設定環境變數。正式環境還需要 `RESEND_API_KEY` 與 `EMAIL_FROM`，`BETTER_AUTH_URL` 請留空。
3. 若使用 Google 登入，在 Google Cloud 加入回呼網址 `https://你的網域/api/auth/callback/google`。

寄信給其他人需要先在 Resend 驗證你自己的網域。還沒驗證時，`EMAIL_FROM` 可以先填 `onboarding@resend.dev` 自己測試，但 Resend 只會寄到你註冊 Resend 帳號的信箱，其他信箱註冊會看到「信件寄送失敗，請稍後再試」。沒有網域時可以先只用 Google 登入。

Vercel Hobby 方案僅限個人非商業用途，收費產品請使用 Pro。

## 自行架站

- 填寫 `BETTER_AUTH_URL`，否則無法寄信與使用 Google 登入。反向代理也要轉送原本的 `Host`。
- 只保留一個正式網址，把 `www.`（或沒有 `www.` 的網址）轉址過去，否則 Google 登入會失敗。
- 登入次數限制依 `x-forwarded-for` 判斷來源。請讓反向代理覆寫這個標頭，不要直接轉送訪客傳來的值，否則限制可以被繞過。

## 換成你的網站

更換 `package.json` 的名稱、`app/layout.js` 的標題與說明、`app/page.js` 的內容、`app/favicon.ico`，以及這份 README。

在 `lib/db/models/` 用 `defineModel()` 建立 model，再透過 `guard(Model, session)` 讀寫。可參考 `project.js` 與 `app/dashboard/`，不需要時可以刪除 `project.js`、`components/project-forms.js` 與 `app/dashboard/` 的內容。登入後會前往 `/dashboard`，請保留這一頁，或同步修改 `components/auth-form.js` 的兩處網址。

公開頁面使用 `publicReader()` 讀取前，先執行 `await connection()`（從 `next/server` 匯入），內容才會即時更新。

## 測試

```bash
npm test            # 權限層
npm run test:auth   # 啟動網站，走完註冊、設定密碼與登入
```

資料隔離測試與登入測試需要設定 `TEST_MONGODB_URI`，請使用專用的測試資料庫，並先關閉 `npm run dev`：

```bash
TEST_MONGODB_URI="..." npm test                       # macOS、Linux
$env:TEST_MONGODB_URI="..."; npm test                 # Windows PowerShell
```

## 授權

MIT。使用的第三方素材請見 `THIRD_PARTY_NOTICES.md`。
