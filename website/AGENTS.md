# ZeroToLive 網站規範

這是純靜態網站，不是給使用者複製的範本。

- 不建立 API Route、Server Action 或任何後端，不接收上傳，不提供檔案下載，不載入第三方腳本。
- 工具、套件、額度與範本文字只改 `lib/stack-config.js`；套件一律鎖定主版本，並先查證官方來源。
- 產出內容只能由預先定義的選項組成，不讀取網址參數或 localStorage；以純文字顯示，不使用 `dangerouslySetInnerHTML`。
- 不得放寬 `vercel.json` 的安全標頭。
- 不得引用這個資料夾以外的檔案。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
