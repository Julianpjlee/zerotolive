# 專案規範

給 AI 與開發者的規則。使用者的明確要求優先於本文件。

## 技術棧

Next.js 16（App Router、JavaScript）、Tailwind CSS 4、shadcn/ui、MongoDB Atlas、Mongoose、Better Auth、Resend、Vercel，以及本文件「加選工具」列出的項目（如果有）。

- 不得自行引入上述以外的套件或服務。需要時先說明理由，取得使用者同意。
- 不使用 TypeScript。新的 UI 元件用 `npx shadcn@4 add <元件>` 加入，不要覆寫既有元件。它會加入 shadcn 官方的 `cn` 套件，這是允許的。
- 這個網站使用自己的資料庫與登入，不與其他網站共用。

## 資料權限（最重要）

- 業務資料的 model 一律用 `lib/db/guard.js` 的 `defineModel()` 建立，放在 `lib/db/models/`。
- 讀寫一律透過 `guard(Model, session)`，`session` 來自 `requireSession()`。
- `list()` 一次最多 100 筆。算筆數用 `count()`，算合計用 `sum()`，需要更多資料用 `listPage()`。
- 需要公開讀取（例如已發佈的文章）時，在 `defineModel()` 設定 `publicWhen`，再用 `publicReader(Model)` 讀取。讀取前先執行 `await connection()`（從 `next/server` 匯入），否則沒有密鑰時無法建置，內容也會停在部署當下。
- `publicReader()` 不會回傳擁有者。需要顯示作者時，在資料中另存使用者同意公開的顯示名稱。
- `publicReader()` 會回傳公開資料的所有欄位。不想公開的內容放在另一個沒有 `publicWhen` 的 model，不要和公開資料放在一起。
- 不要公開寫入，唯一的例外是下一節的 `publicWriter()`。
- 可以重複建立的資料要有每人筆數上限：先新增，再用 `count()` 檢查，超過就刪除剛新增的那一筆並回報，做法見 `app/dashboard/actions.js`。
- 看到「索引建立失敗」的錯誤時，這個 model 的讀寫都會停止。依錯誤訊息請使用者清除重複的資料，或刪除同名的舊索引，不要移除 `unique`。替已有資料的欄位加上 `unique` 前，先確認沒有重複值。
- 不得使用 `mongoose.model()`、`Model.collection`、`mongoose.connection.db` 或原生驅動存取業務資料，這些做法會繞過權限層。
- 其他跨使用者或管理員功能，在 `lib/db/guard.js` 新增具名方法並補測試，不要在頁面裡繞過。
- `user`、`session`、`account`、`verification`、`rateLimit` 由 Better Auth 管理，其他程式不得直接讀寫，也不得放寬它的設定。`guard_counters` 由權限層管理，同樣不得直接讀寫。
- 每個 Server Action 與 Route Handler 都要自行呼叫 `requireSession()` 並驗證輸入，不能只靠頁面擋。訪客送出資料的 Server Action 是例外，見下一節。
- 例外：第三方服務的 Webhook 沒有登入者，改為先驗證簽章。驗證通過後，用事件中由自己寫入的使用者 id 呼叫 `guard(Model, { user: { id } })`；只有訂單編號時，用 `updateVerified(Model, match, data)` 更新那一筆。

## 訪客送出資料（預約、留言、聯絡表單）

- 在 `defineModel()` 的第三個參數設定 `publicWrite: { fields: [...] }`，列出訪客可以填的欄位。文字欄位寫成 `{ type: String, maxlength: 數字 }`（最多 2000），數字欄位一定要有 `min`、`max`。訪客不能填的欄位（例如處理狀態）不要列進去。設了 `publicWrite` 的 model 只給訪客送出用，不要再用 `guard()` 讓會員寫入。
- 只能用 Server Action 送出，不要用 Route Handler。Server Action 不需要 `requireSession()`，但仍要驗證輸入（日期、時段要檢查範圍），然後呼叫 `publicWriter(Model, { sender: await senderAddress() }).create(data)`（`senderAddress` 來自 `lib/sender.js`）。它只能新增，不能讀、改、刪。
- `create()` 只傳 `fields` 列出的欄位，值只能是文字、數字、布林或日期；多的欄位或物件會拋錯，所以不要把整份表單直接傳進去。
- `create()` 回傳 `{ ok: true }` 或 `{ ok: false, reason }`。`reason` 有 `invalid`（內容不合規則）、`duplicate`（`unique` 欄位重複，例如時段已被預約）、`sender`（同一來源送太多次）、`busy`（全站這個小時太多筆）、`full`（總筆數已滿）。每一種都要給訪客看得懂的訊息。
- 預設上限：同一來源每小時 5 筆、全站每小時 100 筆、總共 5000 筆。可在 `publicWrite` 用 `perSenderPerHour`、`perHour`、`total` 調整。預約這類名額有限的資料，把 `perSenderPerHour` 設成 1 到 2，並告訴使用者時段仍可能被亂填，所以站長頁一定要能刪除。不要調鬆到失去保護。重複的值也會用掉一個名額。
- 訪客可填的 `unique` 欄位只能是本來就可以公開的值（例如時段）。不要把信箱或電話設成 `unique`，否則別人可以試出誰已經填過。
- `unique` 的時段在資料刪除後才會釋出。要做「取消」時直接刪除那一筆，不要只改狀態。
- 沒有登入就無法事先知道哪些時段已被預約，重複時回報「已被預約」即可。
- 只有站長讀得到這些資料：頁面先 `requireSession()`，再用 `isOwner(session)` 判斷，通過後用 `ownerInbox(Model, session)`。它的 `list({ filter, sort, limit })`、`listPage({ filter, sort, limit, page })`、`get(id)`、`count(filter)` 與 `guard()` 相同，`filter` 只能比對相等的值；另有 `update(id, data)` 與 `remove(id)`，一次處理一筆。要照時間排序，就把時間存成可以排序的文字（例如 `2026-01-08 10:00`）。
- 已登入但不是站長時，不要顯示任何資料，只顯示一句「這一頁只有站長能看。站長請確認已設定 OWNER_EMAILS 並重新部署」。修改資料的 Server Action 也要各自檢查 `isOwner(session)`。
- 站長是信箱列在環境變數 `OWNER_EMAILS` 的會員。請使用者照這個順序做，只需要重新部署一次：先到 Vercel 專案的 Settings、Environment Variables 新增 `OWNER_EMAILS`，值填他登入 Vercel 的信箱（也就是之後註冊用的信箱，要完全相同）；再打開網站的 `/setup` 照步驟做；最後用同一個信箱註冊。沒有設定 `OWNER_EMAILS` 時沒有人讀得到，資料仍會保存。
- 只有站長需要登入時，首頁的登入連結標示為「店家專用」之類的文字，不要放註冊連結給訪客。
- 訪客送出的內容不會公開。要顯示給其他訪客（例如留言板）時，加一個訪客不能填的欄位當作 `publicWhen` 的條件，預設值必須是不公開，由站長審核後才公開；同一個 model 的所有欄位都會一起公開，不想公開的（電話、信箱）放到另一個 model。
- 訪客填的內容一律當成純文字顯示，不要放進 `dangerouslySetInnerHTML` 或連結網址。匯出成試算表時，開頭是 `=`、`+`、`-`、`@` 的內容前面要加一個單引號。
- 不要寄信到訪客填的信箱，否則別人可以用這個網站寄信騷擾第三者。預設也不寄通知信給站長，請站長登入後查看：每一筆都寄信的話，別人可以把寄信額度用完，連註冊信都寄不出去。使用者堅持要通知時，先停下來說明這一點再討論做法。
- 已知限制：有人換很多來源時，可以把全站每小時的名額用完，其他訪客要等下一個小時。使用者在意時，先說明這一點，再討論要不要加驗證碼（屬於新增第三方服務，要先取得同意）。

## 登入

- 註冊只收姓名與信箱，密碼由信箱主人點開信中連結後設定。不要改成註冊時直接設定密碼，否則別人可以先用受害者的信箱註冊，再登入他的帳號。
- 註冊與忘記密碼的回應，不得透露信箱是否已註冊。
- 修改密碼的 API 預設關閉（`lib/auth.js` 的 `disabledPaths`）。要提供修改密碼時才移除，並要求 `revokeOtherSessions: true`，同時刪除該使用者還沒用過的重設連結。
- 不要放寬 `lib/auth.js` 對第三方登入的檢查：Google 回報信箱未驗證時不建立帳號，也不開放直接送出 Google 憑證的登入（`disableIdTokenSignIn`）。加入其他登入方式前，先確認它會驗證信箱。

## 接手剛部署好的網站

- 第一步先執行 `npm ci`，之後才能跑測試、建置與閱讀 `node_modules` 裡的文件。
- 首頁 `app/page.js` 是起始畫面，先把它換成使用者的網站首頁，並刪除 `components/start-form.js`、`lib/start-prompt.js` 與 `tests/start-prompt.test.js`。
- 同時把範本的痕跡換掉：`app/layout.js` 的標題與說明、`package.json` 的 `name`、`README.md`（改成這個網站的簡短說明：是什麼、怎麼修改、怎麼上線）。`app/favicon.ico` 是範本的圖示，做不出新的就告訴使用者之後要換。
- 多頁網站共用的頁首與頁尾做成元件，由各頁自己引用；不要放進 `app/layout.js`，否則登入頁也會套上。
- 可以用 `next/font/google` 換字型（建置時下載，不需要改安全標頭）。其他套件或服務仍要先取得同意：用使用者聽得懂的話說明「要多裝什麼、為什麼、不裝的話怎麼做」。
- 小事自己決定（用字、排版、預設值），做完後列出你替他決定了什麼，讓他挑要改的；會影響費用、資料或上線的事才先問。
- 推到 `main` 會直接更新正式網站（也就是「部署到正式環境」），所以推之前要先取得使用者同意，問一次就夠。

## 不要把編出來的資料放上線

- 電話、地址、門市、營業時間、價格、信箱、社群帳號、公司登記資料、客戶評價、得獎與認證、統計數字，這些都要用使用者給的。沒給就先問，一次問一件。
- 使用者說還沒有或之後再補時，那一塊先不要放；一定要占位時，在畫面上清楚寫「示範內容」，不要寫成看起來像真的。
- 推到 `main` 之前，把畫面上所有不是使用者提供的內容列給他看（包含示範圖片與文案），他同意才推。
- 不要編造法律文字（隱私權政策、服務條款、退款規定）。需要時請使用者提供，或說明這要由他確認。

## 會員功能

- 網站沒有人需要登入時（介紹型網站、小工具），把 `proxy.js` 的 `MEMBERS` 改成 `false`。登入、註冊、`/dashboard`、`/setup` 與登入 API 都會變成「找不到頁面」，不用刪檔案；首頁也不要放登入或註冊連結，不必向使用者提會員。之後需要時改回 `true`。
- 改成 `false` 後不用刪登入相關的檔案，訪客看不到那些頁面。
- 會員註冊一開始是關的，因為還不能寄信。需要會員時，新首頁要放上 `/sign-up` 與 `/sign-in` 的連結，並請使用者打開網站的 `/setup` 照步驟做。這些步驟要登入第三方服務，由使用者自己完成。`/setup` 顯示找不到頁面，代表已經開好了（或 `MEMBERS` 是 `false`）。
- 做完 `/setup` 後只有站長自己能註冊。要讓其他人註冊，還要在 Resend 驗證自己的網域並設定 `EMAIL_FROM`，或開啟 Google 登入（見 `README.md`）。決定功能要不要靠會員之前，先用簡單的話把這一點告訴使用者。
- 訪客不登入就要送出資料（預約、留言、聯絡表單）時，用「訪客送出資料」一節的 `publicWriter()`，不用改權限層，也不需要先開會員註冊。站長要看這些資料時才需要登入，這時 `MEMBERS` 要是 `true`。
- 修改 `lib/db/guard.js` 卻沒有 `TEST_MONGODB_URI` 可以跑測試時，不要推送。告訴使用者需要一個測試用資料庫，並帶他建立。

## 訪客送出資料（預約、留言、聯絡表單）

- 在 `defineModel()` 的第三個參數設定 `publicWrite: { fields: [...] }`，列出訪客可以填的欄位。文字欄位寫成 `{ type: String, maxlength: 數字 }`（最多 2000），數字欄位一定要有 `min`、`max`。訪客不能填的欄位（例如處理狀態）不要列進去。設了 `publicWrite` 的 model 只給訪客送出用，不要再用 `guard()` 讓會員寫入。
- 只能用 Server Action 送出，不要用 Route Handler。Server Action 不需要 `requireSession()`，但仍要驗證輸入（日期、時段要檢查範圍），然後呼叫 `publicWriter(Model, { sender: await senderAddress() }).create(data)`（`senderAddress` 來自 `lib/sender.js`）。它只能新增，不能讀、改、刪。
- `create()` 只傳 `fields` 列出的欄位，值只能是文字、數字、布林或日期；多的欄位或物件會拋錯，所以不要把整份表單直接傳進去。
- `create()` 回傳 `{ ok: true }` 或 `{ ok: false, reason }`。`reason` 有 `invalid`（內容不合規則）、`duplicate`（`unique` 欄位重複，例如時段已被預約）、`sender`（同一來源送太多次）、`busy`（全站這個小時太多筆）、`full`（總筆數已滿）。每一種都要給訪客看得懂的訊息。
- 預設上限：同一來源每小時 5 筆、全站每小時 100 筆、總共 5000 筆。可在 `publicWrite` 用 `perSenderPerHour`、`perHour`、`total` 調整。預約這類名額有限的資料，把 `perSenderPerHour` 設成 1 到 2，並告訴使用者時段仍可能被亂填，所以站長頁一定要能刪除。不要調鬆到失去保護。重複的值也會用掉一個名額。
- 訪客可填的 `unique` 欄位只能是本來就可以公開的值（例如時段）。不要把信箱或電話設成 `unique`，否則別人可以試出誰已經填過。
- `unique` 的時段在資料刪除後才會釋出。要做「取消」時直接刪除那一筆，不要只改狀態。
- 沒有登入就無法事先知道哪些時段已被預約，重複時回報「已被預約」即可。
- 只有站長讀得到這些資料：頁面先 `requireSession()`，再用 `isOwner(session)` 判斷，通過後用 `ownerInbox(Model, session)`。它的 `list({ filter, sort, limit })`、`listPage({ filter, sort, limit, page })`、`get(id)`、`count(filter)` 與 `guard()` 相同，`filter` 只能比對相等的值；另有 `update(id, data)` 與 `remove(id)`，一次處理一筆。要照時間排序，就把時間存成可以排序的文字（例如 `2026-01-08 10:00`）。
- 已登入但不是站長時，不要顯示任何資料，只顯示一句「這一頁只有站長能看。站長請確認已設定 OWNER_EMAILS 並重新部署」。修改資料的 Server Action 也要各自檢查 `isOwner(session)`。
- 站長是信箱列在環境變數 `OWNER_EMAILS` 的會員。請使用者照這個順序做，只需要重新部署一次：先到 Vercel 專案的 Settings、Environment Variables 新增 `OWNER_EMAILS`，值填他登入 Vercel 的信箱（也就是之後註冊用的信箱，要完全相同）；再打開網站的 `/setup` 照步驟做；最後用同一個信箱註冊。沒有設定 `OWNER_EMAILS` 時沒有人讀得到，資料仍會保存。
- 只有站長需要登入時，首頁的登入連結標示為「店家專用」之類的文字，不要放註冊連結給訪客。
- 訪客送出的內容不會公開。要顯示給其他訪客（例如留言板）時，加一個訪客不能填的欄位當作 `publicWhen` 的條件，預設值必須是不公開，由站長審核後才公開；同一個 model 的所有欄位都會一起公開，不想公開的（電話、信箱）放到另一個 model。
- 訪客填的內容一律當成純文字顯示，不要放進 `dangerouslySetInnerHTML` 或連結網址。匯出成試算表時，開頭是 `=`、`+`、`-`、`@` 的內容前面要加一個單引號。
- 不要寄信到訪客填的信箱，否則別人可以用這個網站寄信騷擾第三者。預設也不寄通知信給站長，請站長登入後查看：每一筆都寄信的話，別人可以把寄信額度用完，連註冊信都寄不出去。使用者堅持要通知時，先停下來說明這一點再討論做法。
- 已知限制：有人換很多來源時，可以把全站每小時的名額用完，其他訪客要等下一個小時。使用者在意時，先說明這一點，再討論要不要加驗證碼（屬於新增第三方服務，要先取得同意）。

## 登入

- 註冊只收姓名與信箱，密碼由信箱主人點開信中連結後設定。不要改成註冊時直接設定密碼，否則別人可以先用受害者的信箱註冊，再登入他的帳號。
- 註冊與忘記密碼的回應，不得透露信箱是否已註冊。
- 修改密碼的 API 預設關閉（`lib/auth.js` 的 `disabledPaths`）。要提供修改密碼時才移除，並要求 `revokeOtherSessions: true`，同時刪除該使用者還沒用過的重設連結。
- 不要放寬 `lib/auth.js` 對第三方登入的檢查：Google 回報信箱未驗證時不建立帳號，也不開放直接送出 Google 憑證的登入（`disableIdTokenSignIn`）。加入其他登入方式前，先確認它會驗證信箱。

## 接手剛部署好的網站

- 首頁 `app/page.js` 是起始畫面，第一步就把它換成使用者的網站首頁，並刪除 `components/start-form.js`、`lib/start-prompt.js` 與 `tests/start-prompt.test.js`。同時把 `app/layout.js` 的標題與說明改成使用者的網站。
- 會員註冊一開始是關的，因為還不能寄信。網站用不到會員時不要提；需要會員時，新首頁要放上 `/sign-up` 與 `/sign-in` 的連結，並請使用者打開網站的 `/setup` 照步驟做。這些步驟要登入第三方服務，由使用者自己完成。`/setup` 顯示找不到頁面，代表已經開好了。
- 做完 `/setup` 後只有站長自己能註冊。要讓其他人註冊，還要在 Resend 驗證自己的網域並設定 `EMAIL_FROM`，或開啟 Google 登入（見 `README.md`）。決定功能要不要靠會員之前，先用簡單的話把這一點告訴使用者。
- 訪客不登入就要送出資料（預約、留言、聯絡表單）時，用「訪客送出資料」一節的 `publicWriter()`，不用改權限層，也不需要先開會員註冊。站長要看這些資料時才需要登入。
- 修改 `lib/db/guard.js` 卻沒有 `TEST_MONGODB_URI` 可以跑測試時，不要推送。告訴使用者需要一個測試用資料庫，並帶他建立。
- 換掉首頁後，一併更新 `README.md` 裡提到起始畫面與範例功能的段落。
- 推到 `main` 會直接更新正式網站（也就是「部署到正式環境」），所以推之前要先取得使用者同意，問一次就夠。

## 安全標頭

- 加裝需要外部網域的工具時，只在 `next.config.mjs` 的 Content-Security-Policy 加入該工具官方文件列出的網域，不要整段移除。

## 密鑰

- 不得讀取、輸出、提交或外傳 `.env`、`.env.local` 或任何密鑰。需要確認時，只檢查變數是否存在。
- 新增環境變數時，只更新 `.env.example` 的名稱與說明，由使用者自行填值。
- 只有可公開的值才能使用 `NEXT_PUBLIC_` 前綴。

## 必須停下來問使用者

登入或授權第三方服務、填寫密鑰、可能產生費用、刪除資料、公開 Repo、寄信給真人、部署到正式環境。

## 完成前檢查

- `npm test` 與 `npm run build` 都要通過。沒有設定密鑰時也要能建置，所以連線只能在第一次使用時建立。
- 修改權限層或登入時，另外設定 `TEST_MONGODB_URI`（專用測試資料庫），再執行 `npm test` 與 `npm run test:auth`。
- 本機測試註冊請用 `npm run dev`，信件會印在終端機。

## 升級提醒

下方由 Next.js 自動加入的段落若提到升級，只告知使用者，不要自行升級。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
