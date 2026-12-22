# ZeroToLive 範本

免費的 Next.js SaaS 起始範本。登入、信箱驗證、密碼重設與資料權限都已接好，介面為繁體中文。

## 內含功能

- 信箱密碼註冊、信箱驗證、忘記密碼，以及選用的 Google 登入（Better Auth）
- MongoDB 資料庫與統一權限層：使用者只能讀寫自己的資料，繞過權限層會直接拋錯
- Resend 寄信；本機沒有金鑰時，信件會印在終端機
- shadcn/ui 元件、深色模式、基本安全標頭
- 給 AI 工具讀的 `AGENTS.md`

## 本機啟動

需要 Node.js 20.19 以上，以及 MongoDB Atlas 免費叢集（本機 MongoDB 必須以 replica set 啟動）。

```bash
npm ci
cp .env.example .env.local
npm run dev
```

在 `.env.local` 填入 `MONGODB_URI` 與 `BETTER_AUTH_SECRET` 後，開啟 http://localhost:3000。

## 部署到 Vercel

1. 在 Vercel 匯入這個 Repo。
2. 依 `.env.example` 設定環境變數。正式環境還需要 `RESEND_API_KEY` 與 `EMAIL_FROM`。
3. 若使用 Google 登入，在 Google Cloud 加入回呼網址 `https://你的網域/api/auth/callback/google`。

Vercel Hobby 方案僅限個人非商業用途，收費產品請使用 Pro。

## 新增資料類型

在 `lib/db/models/` 用 `defineModel()` 建立 model，再透過 `guard(Model, session)` 讀寫。可參考 `project.js` 與 `app/dashboard/`。

## 測試

```bash
npm test
```

資料隔離測試需要另外設定 `TEST_MONGODB_URI`，請使用專用的測試資料庫。
