# 專案規範

`website/` 與 `template/` 是兩個獨立專案，工作前先確認要改哪一個，並閱讀該資料夾的 `AGENTS.md`。

- 不得讓任一邊引用另一邊的檔案、套件或設定，也不要抽出共用資料夾。
- 不要在根目錄安裝套件或新增 `package.json`。
- 修改 `website/lib/stack-config.js` 的 `ATTACHED_FILES` 所列的範本檔案（登入、權限層、寄信、`next.config.mjs` 等）後，執行 `node scripts/sync-guard.mjs`。
- 修改 `website/lib/payment-source.js` 或權限層後，執行 `node scripts/test-payment.mjs`（設定 `TEST_MONGODB_URI` 才會測試訂單）。
- 完成前執行 `node scripts/check-boundaries.mjs`，並在有修改的資料夾執行 `npm test` 與 `npm run build`。
