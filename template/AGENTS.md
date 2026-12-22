# 專案規範

給 AI 與開發者的規則。使用者的明確要求優先於本文件。

## 技術棧

Next.js 16（App Router、JavaScript）、Tailwind CSS 4、shadcn/ui、MongoDB Atlas、Mongoose、Better Auth、Resend、Vercel。

- 不得自行引入上述以外的套件或服務。需要時先說明理由，取得使用者同意。
- 不使用 TypeScript。新的 UI 元件優先用 `npx shadcn@4 add <元件>` 加入。
- 這個網站使用自己的資料庫與登入，不與其他網站共用。

## 資料權限（最重要）

- 業務資料的 model 一律用 `lib/db/guard.js` 的 `defineModel()` 建立，放在 `lib/db/models/`。
- 所有讀寫一律透過 `guard(Model, session)`，`session` 來自 `requireSession()`。
- 不得使用 `mongoose.model()`、`Model.collection`、`mongoose.connection.db` 或原生驅動存取業務資料，這些做法會繞過權限層。
- 需要跨使用者或管理員功能時，在 `lib/db/guard.js` 新增具名方法並補測試，不要在頁面裡繞過。
- `user`、`session`、`account`、`verification`、`rateLimit` 由 Better Auth 管理，其他程式不得直接讀寫，也不得放寬它的設定。
- 每個 Server Action 與 Route Handler 都要自行呼叫 `requireSession()` 並驗證輸入，不能只靠頁面擋。

## 密鑰

- 不得讀取、輸出、提交或外傳 `.env`、`.env.local` 或任何密鑰。需要確認時，只檢查變數是否存在。
- 新增環境變數時，只更新 `.env.example` 的名稱與說明，由使用者自行填值。
- 只有可公開的值才能使用 `NEXT_PUBLIC_` 前綴。

## 必須停下來問使用者

登入或授權第三方服務、填寫密鑰、可能產生費用、刪除資料、部署到正式環境。

## 完成前檢查

`npm test` 與 `npm run build` 都要通過。修改權限層時，另外設定 `TEST_MONGODB_URI`（專用測試資料庫）執行資料隔離測試。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
