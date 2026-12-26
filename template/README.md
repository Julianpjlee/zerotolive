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

在 `.env.local` 填入 `MONGODB_URI`與 `BETTER_AUTH_SECRET`，再開啟終端機顯示的網址。資料庫由 Vercel 建立時，可以用 `npx vercel env pull .env.development.local` 取得 `MONGODB_URI`。

註冊信會印在終端機。`npm run build` 加 `npm start` 屬於正式模式，沒有設定 Resend 時註冊頁會停用。

## 部署到 Vercel

用 ZeroToLive 網站上的「一鍵部署」按鈕，不用準備任何值：

1. 按下按鈕，登入 Vercel。
2. Vercel 會請你建立 MongoDB Atlas 資料庫，選 Free 方案即可，連線字串會自動填好。
3. 按 Deploy。

網站上線後，首頁是起始畫面：寫一句你想做什麼，按「複製給 AI」，貼到 AI 工具，它會接著改這個專案。

會員註冊一開始是關的。等網站需要會員時，打開 `/setup` 照步驟開啟寄信（在 Vercel 加入 Resend）。

- 登入密鑰 `BETTER_AUTH_SECRET` 可以不填：資料庫由 Vercel 建立時，會由資料庫密碼自動推導（見 `lib/auth-secret.js`）。自己到 Atlas 建立資料庫時必須自己設定。連線字串要和密鑰一樣小心保管。更換資料庫密碼後，所有人都要重新登入。
- 已經有 Vercel 專案時，也可以在專案的 Storage 分頁選 Create Database、MongoDB Atlas，效果相同。想自己到 Atlas 建立資料庫也可以，這時要自己填 `MONGODB_URI` 與 `BETTER_AUTH_SECRET` 兩個值。
- `BETTER_AUTH_URL` 請留空。若使用 Google 登入，在 Google Cloud 加入回呼網址 `https://你的網域/api/auth/callback/google`。

### 只有自己能註冊的階段

`EMAIL_FROM` 留空時，信只會寄到你註冊 Resend 的那個信箱，所以只有你自己能註冊，其他人會看到「目前還沒開放註冊」。

要開放他人註冊，先在 Resend 驗證你自己的網域，再把 `EMAIL_FROM` 設成該網域的寄件人並重新部署。沒有網域時可以先只用 Google 登入。

Vercel Hobby 方案僅限個人非商業用途，收費產品請使用 Pro。

## 自行架站

- 填寫 `BETTER_AUTH_URL`，否則無法寄信與使用 Google 登入。反向代理也要轉送原本的 `Host`。
- 只保留一個正式網址，把 `www.`（或沒有 `www.` 的網址）轉址過去，否則 Google 登入會失敗。
- 登入次數限制依 `x-forwarded-for` 判斷來源。請讓反向代理覆寫這個標頭，不要直接轉送訪客傳來的值，否則限制可以被繞過。

## 換成你的網站

更換 `package.json` 的名稱、`app/layout.js` 的標題與說明、`app/page.js` 的內容、`app/favicon.ico`，以及這份 README。

在 `lib/db/models/` 用 `defineModel()` 建立 model，再透過 `guard(Model, session)` 讀寫。可參考 `project.js` 與 `app/dashboard/`，不需要時可以刪除 `project.js`、`components/project-forms.js` 與 `app/dashboard/` 的內容。登入後會前往 `/dashboard`，請保留這一頁，或同步修改 `components/auth-form.js` 的兩處網址。

網站沒有人需要登入時，把 `proxy.js` 的 `MEMBERS` 改成 `false`：登入、註冊、`/dashboard`、`/setup` 都會變成「找不到頁面」，之後需要時再改回 `true`。

公開頁面使用 `publicReader()` 讀取前，先執行 `await connection()`（從 `next/server` 匯入），內容才會即時更新。

訪客不登入就要送出資料（預約、留言、聯絡表單）時，用 `publicWriter()`：只能新增，並有每小時與總筆數上限。這些資料只有信箱列在 `OWNER_EMAILS` 的站長能用 `ownerInbox()` 讀取。做法見 `AGENTS.md` 的「訪客送出資料」。網站前面另外放了代理服務（例如 Cloudflare）時，所有訪客可能被當成同一個來源，共用每小時的名額。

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
