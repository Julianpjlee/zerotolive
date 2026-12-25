# ZeroToLive 網站規範

這是純靜態網站，不是給使用者複製的範本。

- 不建立 API Route、Server Action 或任何後端，不接收上傳，不提供檔案下載，不載入第三方腳本。
- 工具、套件、額度與範本文字只改 `lib/stack-config.js`，寄信範例只改 `lib/email-source.js`，付款程式碼只改 `lib/payment-source.js`；套件一律鎖定主版本，並先查證官方來源。
- 產出內容只能由預先定義的選項組成，不讀取網址參數或 localStorage；以純文字顯示，不使用 `dangerouslySetInnerHTML`。
- 唯一的例外是「產生登入密鑰」（`components/secret-button.js`）：只能用瀏覽器的 `crypto.getRandomValues` 產生，不儲存、不傳送、不放進網址或任何連結，平常也不顯示在畫面上。
- 不得放寬 `vercel.json` 的安全標頭。
- 不得引用這個資料夾以外的檔案。`lib/template-source.js` 是自動產生的，不要手動修改。
- 修改畫面、安全標頭或 `scripts/postbuild.mjs` 後，建置並執行 `npm run test:browser`。
- 下方由 Next.js 自動加入的段落若提到升級，只告知使用者，不要自行升級。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
