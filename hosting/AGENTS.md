# ZeroToLive 代管後台規範

客戶寫一兩句話（聯絡方式、地址、營業時間可以先不填），按「生成」就拿到一個完整的網站和網址。這是跑在 Cloudflare Workers 上的後台，資料放在 D1。**還在試用階段，沒有上線。**

- 這是獨立專案：不引用 `website/`、`template/` 的任何檔案，也不被它們引用。
- 客戶填的內容一律經過 `src/html.js` 的 `escape()` 才放進 HTML。不要放寬 Content-Security-Policy。
- 客戶的網站完全沒有腳本。整個後台只有一支腳本，只給建立者的完成頁用（見「唯一的腳本」）；不要再加第二支，也不要寫行內腳本。
- 唯一允許的第三方請求是 Google Fonts 的思源宋體（Noto Serif TC），CSP 只為它開放；不要再加別的外部資源。圖片只有客戶的網站開放 `img-src 'self'`，給自己網域下的小圖示與照片用。
- 照片的網址只由我們自己組，客戶與 AI 都只能給代號（見「照片」）。客戶寫的網址永遠不會變成 `src`。
- 客戶只能填內容，不能決定版面、HTML 或網址名稱。
- 客戶寫的網址永遠不會變成 `href`。連結的網址只由我們自己組，規則見「聯絡方式的連結」。
- 客戶的網站都在同一個網域的子網域下，彼此不可信任：不要設定 `Domain=` 的 Cookie，表單只接受後台自己送出的（見「表單的來源與大小」）。
- 客戶的網站只有讀取（`GET /`、`GET /_z/icon.svg`、`GET /_z/photo/<32 個十六進位字元>`、草稿的預覽 `GET /_z/preview/<64 個十六進位字元>` 與它的照片 `…/photo/<32 個十六進位字元>`，以及靜態的 `/_z/stock/*.jpg`），不放表單或登入。
- 客戶寫的內容不可以在後台的網域畫成「一整頁網站」（`siteBody()` 只在客戶的網域用）。後台的頁面只把客戶的字放在輸入框與清單裡，一樣經過 `escape()`。
- 內容放在 `site_versions`，每次發布新增一筆，不覆蓋舊的；`sites.live_version` 指向公開的那一版，`sites.prev_version` 是可以「回到上一版」的那一版，還沒發布的修改在 `drafts`（一個網站最多一份）。一個網站只留這三份，其餘的在發布的同一個 `batch` 裡刪除（`src/versions.js`）。
- 上線後不改已經存在的 migration，改資料表時新增檔案。
- 入口檔 `src/index.js` 只能匯出 Worker 本身，共用常數放別的檔案（長度上限在 `src/limits.js`）。
- 完成前執行 `npm test`（會啟動本機的 Workers 執行環境與 D1；四個測試檔一個接一個跑，伺服器分別用 8799、8798、8797，照片與修改的測試需要 `python3` 與 Pillow）與 `npm run build`。
- 測試不要寫死示意照片的檔案內容、尺寸或說明文字：那些會跟著換照片而變。可以檢查的是「每一張都是 `kind: "photo"`、來源／作者／授權有寫、檔案是 250 KB 以內而且沒有 EXIF（APP1）的 JPEG」。
- 必須停下來問使用者：登入 Cloudflare、部署、購買網域、任何會產生費用的動作。

## 流程

基本網址 `GET /` 是表單，`POST /` 依序是 `generate()` → `normalize()` → 存成第 1 版 → 轉到 `/done/<名稱>`，同時發一個 `__Host-claim-<名稱>` Cookie。客戶的網站在 `site-xxxxxxxx.BASE_DOMAIN`。

表單欄位（上限在 `src/limits.js`，以「字」計算）：

- `prompt`：必填，`PROMPT_MAX` 300 字。
- `contact`：選填，`CONTACT_MAX` 60 字。只填一種：電話、Email、「IG：@帳號」或「LINE：帳號」。
- `address`（地址或地區）、`hours`（營業／服務時間）：選填，各 `EXTRA_MAX` 60 字，收在「想多填一點」裡。
- 沒填 `prompt` 或任何一欄超過上限：400，退回表單，四個欄位都留著。

完成頁 `/done/<名稱>` 任何人拿到網址都能開，但「修改網站」（修改網站內容、還沒發布的修改、回到上一版）、「網站上還沒有這些」（`missing`）、「放上自己的照片」的表單與「現在放著的照片」（每一張一顆「拿掉」）只給建立的那個瀏覽器看：請求要帶 `__Host-claim-<名稱>` Cookie，而且雜湊後和 `sites.claim_hash` 一樣（`src/sites.js` 的 `ownsSite()`）。沒有 Cookie 或值不對，只顯示網址，也沒有腳本。

後台的網址只有這些，其餘 404：

- `GET /`、`POST /`：表單與生成。
- `GET /done/<名稱>`：完成頁。網址上的 `?demo=` 決定標題下面那句說明（見「生成」）；`?did=` 是剛做完的事（`published`／`discarded`／`restored`／`same`，`pages.js` 的 `DID`），只給建立者看，其他寫法不顯示。
- `POST /done/<名稱>/photo`：上傳一張照片（只有建立者），成功後轉回完成頁，照片馬上公開。
- `POST /done/<名稱>/photo/remove`：拿掉一個位置的照片（只有建立者），成功後轉回完成頁，照片馬上不再公開。
- `/edit/<名稱>` 底下七個（只有建立者，見「客戶自己修改網站」）：`GET`／`POST /edit/<名稱>`、`GET …/review`、`GET …/preview`、`POST …/publish`、`POST …/discard`、`POST …/restore`。
- `GET /_z/style.css`、`GET /_z/site.css`、`GET /_z/upload.js`（腳本只有後台的網域有，客戶的網域是 404）。
- `/_z/stock/*.jpg`：`public/` 裡的靜態檔案（`wrangler.jsonc` 的 `assets`），不經過 Worker。`public/` 只放可以公開的檔案。

## 表單的來源與大小

- 後台的 POST 先過 `src/http.js` 的 `sameOrigin()`，不過就是 403，不讀內容。規則：
  - 有 `Sec-Fetch-Site` 時必須是 `same-origin`，而且 `Origin` 要嘛沒有、要嘛和後台的網址完全一樣。
  - 沒有 `Sec-Fetch-Site` 時，`Origin` 必須和後台的網址完全一樣。
  - 其餘一律拒絕：兩個都沒有、`Origin: null`、`none`、`same-site`（客戶的子網域）、`cross-site`。
- 所以後台自己的表單頁與完成頁送 `Referrer-Policy: same-origin`（`no-referrer` 會讓瀏覽器送出 `Origin: null`，表單會被自己擋掉）。客戶的網站與「找不到」的頁面維持 `no-referrer`。
- `readForm()` 只收 `application/x-www-form-urlencoded`，而且一定要有 `Content-Length`：整數、不超過 `BODY_MAX`（16 KB）；只有修改網站的表單（`POST /edit/<名稱>`）欄位多，上限是 `EDIT_BODY_MAX`（64 KB）。分段上傳（chunked）或沒寫長度的不收。讀的時候自己再數一次，超過就中斷。不合的一律 400。
- 唯一的例外是上傳照片（`src/photos.js` 的 `receivePhoto()`）：只有 `POST /done/<名稱>/photo` 收 `multipart/form-data`，上限是 `PHOTO_BODY_MAX`。一樣先過 `sameOrigin()`，一樣要有 `Content-Length`、自己再數一次（`readBytes()`）；而且先確認是建立者才讀內容，內容在上限以內才交給內建的解析器。其他網址不要收 multipart。
- 拿掉照片（`receiveRemoval()`）是一般的表單，走 `readForm()`，一樣先過 `sameOrigin()`、先確認是建立者才讀內容。
- 本機注意：`wrangler dev` 前面的代理會改寫標頭裡的網址，`https://` 或帶 `:80` 的 `Origin` 在本機會被當成一樣。這只發生在本機，規則用 `sameOrigin()` 的單元測試確認。

## 內容格式

- 網站內容是一份結構化的 JSON，格式見 `src/content.js`。`normalize()` 是唯一的關卡：不管內容是 AI 寫的還是客戶改的，寫入前、讀出後都要經過它。
- `normalize()` 只留認得的欄位、限制長度與數量；缺少名稱或主標題時回傳 `null`。新增欄位時先改這裡。
- 每個文字欄位都經過 `text()`：控制字元換成空白；看不見的字元整個拿掉（所有格式字元 `\p{Cf}`、韓文填充字元 U+115F／U+1160／U+3164／U+FFA0、標籤字元 U+E0000–U+E0FFF、落單的代理字元）；疊在同一個字上的組合符號最多留兩個；長度依「字」裁切。只有故事內文可以分段。
- 版型三種（`food` 餐飲、`service` 服務業、`portfolio` 個人作品），每種版型有自己的配色清單。版型、配色、圖示只能從清單選，而且一定要是字串（陣列、物件不放行），不接受自訂的顏色或樣式。
- 版面固定在 `src/site-html.js` 與 `src/site-css.js`，三種版型的區塊順序與長相刻意不同。
- 圖示只能用名稱從 `src/icons.js` 選，全部是自己畫的 SVG。
- 照片的欄位是 `photos: { hero, story, gallery: [最多 6] }` 與每個品項的 `photo`，值是空字串或代號，規則見「照片」。沒有照片的位置維持原本的設計（拱門招牌、圖示、圓盤）。

## 照片

照片只有兩種來源，內容裡只存代號，網址由 `src/site-html.js` 自己組；`normalize()` 檢查一次，畫面再檢查一次，對不上的一律當作沒有照片。

- `stock:<代號>`：內建的示意照片，網址 `/_z/stock/<代號>.jpg`，檔案在 `public/_z/stock/`，清單在 `src/stock.js` 的 `STOCK`。
- `upload:<32 個十六進位字元>`：客戶上傳的照片，網址 `/_z/photo/<代號>`，只在這個網站自己的網域拿得到。

示意照片的規則：

- 現在六張都是真的照片（`food-1`–`3`、`service-1`–`3`，Unsplash License），每一列都是 `kind: "photo"`。
- 授權必須允許商用、不必標示出處、可以放在自己的空間（不可以直接連別人的網址）。來源（照片頁的網址）、作者、授權、下載日期記在 `src/stock.js` 那一列（`source`、`author`、`license`、`downloaded`）；查不到來源的不放。
- 畫面裡不可以有認得出來的人、商標或別家店的招牌。主體放中間：同一張會被裁成直的與橫的，四邊都可能被切掉。
- 每一張示意照片在網站上都帶「示意圖」標籤（`site-html.js` 自動加），不可以拿掉，免得訪客以為是這家店的實際商品。
- 只能放在封面（`hero`）與故事（`story`），而且只能用在 `templates` 列出的版型。**品項、相簿、個人作品版型一律不放示意照片**（會被當成實際商品或本人的作品）。
- 生成時由 `src/generate.js` 的 `defaultPhotos()` 決定：餐飲與服務業（包含對不到範例時）放 `<版型>-1` 當封面、`<版型>-2` 放故事旁邊。AI 不能選照片。
- 畫面只放 `kind: "photo"` 的（`site-html.js` 的 `source()`）；其他的 `kind`（例如暫時色塊用的 `placeholder`）當作沒有照片，完成頁也不列。不要再放 `placeholder` 進清單。
- 加一張（步驟也寫在 `src/stock.js` 開頭）：
  1. 檔案放 `public/_z/stock/<代號>.jpg`：JPEG，長邊 1600 像素左右，250 KB 以內（盡量 200 KB 以下），重新存檔拿掉 EXIF 等附加資料。
  2. 在 `STOCK` 加一列：`templates`（只能是 `food`、`service`）、`alt`、`width`／`height`（檔案實際的像素）、`kind: "photo"`、`source`、`author`、`license`、`downloaded`。
  3. 換照片時用新的代號，不要覆蓋舊檔（瀏覽器會把檔案留一個星期，`public/_headers`）。生成時只會自動放 `-1` 與 `-2`；其他代號只是備用。
- 建立者可以在完成頁把示意照片拿掉；拿掉後不會再自己放回來（只在生成的那一刻放一次）。

上傳與拿掉的規則（`src/photos.js`、`src/images.js`，上限在 `src/limits.js` 與 `src/images.js`）：

- 只有建立者能上傳（`ownsSite()`），一次一張，位置是 `hero`、`story`、`gallery`（接在最後）或 `item-<第幾個品項，從 0 開始>`。
- 只收 JPEG、PNG、WebP。只看檔案本身的位元組與結構（`inspect()`），不看檔名與瀏覽器說的類型；被截斷的、圖片後面接著別的資料的、動畫都不收。
- 尺寸：寬和高都要在 `SIDE_MIN`–`SIDE_MAX`（200–6000 像素），而且寬乘高不超過 `PIXELS_MAX`（2400 萬像素）。我們不解碼，這是替訪客的瀏覽器擋「檔案很小、解開很大」的圖。
- 存檔前拿掉拍攝地點（GPS）、裝置型號、縮圖、XMP、IPTC、註解、文字區塊，只留解碼需要的段落與 JPEG 的方向。不解碼像素（免費方案的 CPU 時間很少），所以伺服器不縮圖。
- 留下來、但會檢查的：
  - 色彩描述檔（ICC）會影響顏色，所以留著；它本身能夾帶文字（描述、版權、製作軟體），所以對客戶只說「移除拍攝地點、裝置等隱藏資訊」，**不要寫成「所有附加資料」**。
  - ICC 只留看起來是真的（開頭寫的長度對得上、有 `acsp` 記號）而且不超過 `ICC_MAX`（128 KB）的；JPEG 分成好幾段時，段數與編號都要對。不合的整份丟掉，照片照收。
  - PNG 的 `iCCP`：名稱改成固定的 `icc`，壓縮的內容不解開，只看格式與大小；不合的整個區塊丟掉。
  - PNG 的 `PLTE`：全彩（色彩類型 2、6）用不到調色盤，丟掉；調色盤圖片照留。
  - WebP 的 `ALPH`：標頭沒有宣告透明就丟掉；`ICCP` 不像真的描述檔就丟掉，標頭的記號跟著改。
- 大小與數量：一張 `PHOTO_MAX`（1.5 MB，處理後）、整個請求 `PHOTO_BODY_MAX`、一個網站 `PHOTOS_PER_SITE`（12 張）而且合計 `PHOTOS_SITE_BYTES`（6 MB）、相簿 `GALLERY_MAX`（6 張）、全部網站合計 `PHOTOS_TOTAL_MAX`。張數與大小算的是「留著的檔案」（公開的那一版、上一版、草稿用到的，見下一條），而且在寫入的同一句 SQL 裡檢查，同時送很多張也不會超過。完成頁寫的數字就是留著的張數與大小，不要寫成「換掉的不算」。
- 每上傳或拿掉一張就發布成新的一版（照片、新版本、`live_version`／`prev_version`、清理在同一個 `batch` 裡）；原本公開的那一版變成上一版，更早的刪除（`prune()`）。
- 資料庫裡留著的照片 = 公開的那一版、上一版、草稿，三份內容裡「放照片的位置」用到的；其餘的在同一個 `batch` 裡刪除（`src/versions.js` 的 `sweep()`，條件整個寫在 SQL 裡）。所以被換掉、拿掉的照片會多留一陣子（回到上一版用得到），等下一次發布把那一版擠掉才真的刪除，這段時間仍然算在張數與空間裡。對客戶要照實說（完成頁有寫），不要寫成「檔案馬上刪除」。
- 張數滿了的時候不能直接換掉現有的照片（被換掉的那一張還要留給上一版）：先拿掉一張，再放新的。
- 有草稿的時候不能上傳或拿掉照片（`PHOTO_ERRORS.draft`，409；SQL 裡也有 `NO_DRAFT` 的條件）：照片是直接改公開的那一版，會和草稿對不上。完成頁這時候不顯示照片表單，也不載入腳本。
- 拿掉（`POST /done/<名稱>/photo/remove`）：欄位 `slot` 是 `hero`、`story`、`gallery-<第幾張>`、`item-<第幾個品項>`（都從 0 開始），選填的 `was` 是送出時那個位置的照片代號；有給就要對得上，免得在舊的分頁按下去、拿掉的是後來才放的另一張。上傳的與示意照片都可以拿掉。那個位置沒有照片或對不上：400，網站不變。
- 完成頁（只有建立者）列出網站上看得到的每一張照片，各有一顆「拿掉」；那是一般的表單，不需要腳本。
- 送出照片（`servePhoto()`）只送公開那一版的內容裡有的代號：被換掉、拿掉的一律 404（就算檔案還留給上一版）。草稿用到的照片只從預覽的網址送（`servePreviewPhoto()`，`Cache-Control: no-store`）。一定同時比對網站名稱，別的網站的代號拿不到，後台的網域也沒有。
- 標頭固定：我們自己判斷的 `Content-Type`、`X-Content-Type-Options: nosniff`、`Content-Security-Policy: default-src 'none'`、`Cross-Origin-Resource-Policy: same-origin`、`Content-Disposition: inline`、`Cache-Control: public, max-age=86400`（`PHOTO_CACHE`）。代號不重複使用。
- 快取：瀏覽器最多留一天，沒有 `immutable`，所以拿掉的照片最多一天後從訪客的瀏覽器消失。不放進 Cloudflare 的節點快取（不用 `caches.default`）。之後要加節點快取，時間不可以超過 `max-age`，而且拿掉照片時要清掉。
- 試用階段照片直接存在 D1 的 `photos` 資料表（`migrations/0002_photos.sql`，一筆最大 2,000,000 位元組）。要不要改放 R2 是上線前的決定；改的時候上面的檢查與標頭都要留著。

## 唯一的腳本

- 整個後台只有 `/_z/upload.js`（內容在 `src/photos.js` 的 `UPLOAD_JS`）：送出前在瀏覽器裡把太大的照片縮小（`PHOTO_SHRINK_OVER`、`PHOTO_SHRINK_SIDE`），因為伺服器沒辦法縮圖。它不連網路、不碰 Cookie，失敗就照原樣送出。
- 只有建立者看到的完成頁載入它（`<script src="/_z/upload.js" defer>`），那一頁的 CSP 在最後多一條 `script-src 'self'`；有草稿時那一頁沒有上傳表單，也就不載入。別人看到的完成頁、表單頁、修改網站的每一頁、預覽、「找不到」的頁面與所有客戶的網站都沒有 `<script>`，CSP 也沒有 `script-src`。
- 腳本只是幫忙：沒有腳本表單也能送，伺服器對每個檔案做一樣的檢查，不會因為瀏覽器處理過就放鬆。
- 不可以有行內腳本、事件屬性、`unsafe-inline`、nonce 或別的網域的腳本。要在別的頁面用腳本之前，先停下來問使用者。

## 客戶網站的頁面

- `<head>` 有分享用的 `og:type`、`og:site_name`、`og:title`、`og:description` 與 `theme-color`（品牌色，來自 `src/site-css.js` 的 `THEME`）。還沒有 `og:image`。
- 小圖示 `GET /_z/icon.svg` 只有客戶的網域有：品牌色的底加上名稱的第一個字（經過 `escape()`）。網址固定，不帶任何客戶的字。
- CSP 多一條 `img-src 'self'`（小圖示與照片），只有客戶的網站有；不要放寬成別的來源。頁面上的 `src` 只會是 `/_z/stock/<代號>.jpg`、`/_z/photo/<32 個十六進位字元>`；預覽頁是 `/_z/preview/<鑰匙>/photo/<32 個十六進位字元>`（`siteBody()` 的 `photoBase`，只接受這一種寫法）。
- `<img>` 的屬性都是我們自己寫的，只有 `alt` 是文字（經過 `escape()`）：封面「<名稱>的照片」、故事「<名稱>的故事照片」、相簿「<名稱>的相簿照片 N」（個人作品是「<名稱>的作品 N」）、品項用品項名稱；「的」前面不加空白。示意照片用 `STOCK` 裡的 `alt`。外框的長寬比由 CSS 決定，載入前後版面不會跳。
- 選單裡最主要的那個連結是 `class="key"`；同一區有的品項有照片、有的沒有時，沒有的加 `no-photo`。個人作品的相簿用 `object-fit: contain`，作品不會被裁掉。
- 資訊（`info`）只出現在聯絡區塊，頁尾不重複。`info` 沒有資料時整個聯絡區塊不出現。

## 聯絡方式的連結

規則在 `src/site-html.js` 的 `link()`。**絕對不要用客戶寫的網址組 `href`。**

- 只看客戶填的「聯絡方式」那一列（`info` 裡標籤是「聯絡方式」的）；地址、時間與範例裡的事實就算寫成電話或 Email 的樣子，也只顯示文字。
- 只有「整個值完全符合」下面四種寫法之一才做成連結，網址由我們自己組：
  - 電話（去掉空白、括號、連字號後是 8 到 13 個數字，前面可以有 `+`）→ `tel:<數字>`
  - Email → `mailto:<原樣>`
  - `IG` 或 `Instagram`，接冒號或 `@`，再加帳號（`IG：@name`、`IG@name`）→ `https://www.instagram.com/<帳號>/`。帳號至少 3 個字，而且不是 Instagram 自己的頁面（`explore`、`accounts`、`reels`……清單在 `INSTAGRAM_RESERVED`）。
  - `LINE` 或 `LINE ID`，接冒號或 `@`，再加帳號（`LINE: id`、`LINE@shop`）→ 一般帳號 `https://line.me/ti/p/~<帳號>`；`@` 開頭的官方帳號 `https://line.me/R/ti/p/@<帳號>`。帳號至少要有一個英數字。
  - 前綴後面沒有冒號或 `@` 的（`IG me`、`line me`、`LINE alley`）是一般句子，不做成連結。
- 對外的兩種（IG、LINE）加 `rel="noopener noreferrer"`。
- 其他一律只顯示文字：網址、`javascript:`、夾帶參數的 Email（`a@b.co?bcc=x`）、`IG：@a/../b`、換行或百分比編碼的把戲、全形數字、同時寫兩種聯絡方式。
- 認得出來時，「聯絡方式」這個標籤換成 電話／Email／IG／LINE，值只留帳號；認不出來就維持「聯絡方式」。認得出來的那一個另外做成一顆按鈕。
- 要支援新的聯絡方式時，加一種嚴格的寫法與我們自己組的網址，並在測試的 `LINKS` 與 `PLAIN` 各補例子。

## 生成

- `src/generate.js` 的 `generate()` 有兩條路，結果都再經過 `normalize()`：
  - 沒有 `AI` 綁定（**現在的狀態**，`wrangler.jsonc` 裡沒有）：模擬。依關鍵字挑一份事先寫好的範例（`source: "sample"`），對不到就只用客戶自己寫的字（`source: "fallback"`，名稱與引言依「字」裁切）。
  - 有 `AI` 綁定（`env.AI`）：呼叫 Workers AI（`src/ai.js` 的 `generateWithAI()`，`source: "ai"`）。失敗或當天額度用完時只用客戶自己寫的字（`fallback`），不會改用範例；`reason` 是 `quota`／`busy`／`invalid`／`error`。
- 不是 AI 寫的都標記 `simulated`，完成頁在標題正下方老實說明是哪一種（`src/pages.js` 的 `NOTES`、`noteFor()`），代號跟著留在網址上：
  - `?demo=1`：用的是事先寫好的範例（`source: "sample"`）。
  - `?demo=own`：只用了客戶自己寫的字（`fallback`：沒有接 AI 又對不到範例，或 AI 沒有寫出能用的內容）。
  - `?demo=busy`：AI 當天額度用完或暫時沒有容量（`reason` 是 `quota`／`busy`），先只用客戶自己寫的字。
  - 其他寫法什麼都不顯示；網址上的字不會被放進頁面（`readNote()` 只認這三個）。新增一種時三個地方一起改：`NOTES`、`NOTE_CODES`、`noteFor()`。
- 範例文案對應的是「範例介紹」（假想客戶會寫的那段話），是模擬 AI 會怎麼寫，不是照客戶實際寫的話。關鍵字對到就整份拿去用，所以範例裡的事實不一定是這位客戶說的。這只能留在試用階段。
- AI 一樣要遵守 `RULES`（系統提示直接帶入），範例自己也遵守。
- `RULES` 的重點（原文在 `src/generate.js`，改規則時改那裡）：
  - 不編造事實：電話、地址、營業時間、價格、評價、得獎、年資、客戶名單、任何數字。
  - 不編造規定：客戶沒說的規定、承諾、作業流程不要寫。
  - 不替客戶加形容或感受，不寫湊字數的句子；沒有新的事可以說，那一欄就留空。
  - 產品與服務只列客戶提到的項目，不自己多加品項或規格。
  - 同一件事整頁最多出現兩次；引言（`hero.lead`）與故事不要把品項再列一遍。
  - 品項說明只是把名稱換句話說就留空；標籤不重複品項名稱；小標和標題講同一件事就留空。
  - 主標題自己斷行，每行不超過 8 個字。繁體中文，句子短，不誇大，不用英文裝飾。
- 客戶提過的事實放進 `info`；沒提到的放進 `missing`，只顯示在完成頁給建立的人看，不會出現在公開網站上。
- 地址、營業時間、聯絡方式只能來自客戶自己填的欄位：原樣放進 `info`，不經過 AI，也絕不由 AI 產生。有填的從 `missing` 拿掉；沒填聯絡方式就在 `missing` 提醒一次。
- 地址與時間在網站上的標籤跟著版型走（`src/generate.js` 的 `PLACE_LABELS`）：餐飲「地址／營業時間」、服務業「服務地區／服務時間」、個人作品「所在地／方便聯絡的時間」；對不到範例時用服務業的。聯絡方式的標籤是「聯絡方式」。
- `info` 最多 `INFO_MAX`（6）列。客戶自己填的三列一定留著：範例或 AI 寫的先切到剩下的列數，再接上客戶的，不會被擠掉。
- 客戶填了地址，範例裡講地區的那一列（標籤有 所在地、服務範圍、地區、地址）就拿掉；填了時間，標籤有「時間」的那一列就拿掉，免得兩邊對不上。

## AI（還沒打開）

`src/ai.js` 只有在 `AI` 綁定存在時才會被用到。**還沒有在真的帳號上跑過**，程式裡標「待實測」的地方要在登入後確認。

- 模型：主要 `@cf/zai-org/glm-4.7-flash`，備用 `@cf/google/gemma-4-26b-a4b-it`（`MODELS`；可以用環境變數 `AI_MODEL`、`AI_FALLBACK_MODEL` 換）。一次生成最多呼叫兩次，額度用完就不重試。
- 模型的輸出一律當成不可信的資料：先限制大小（`RAW_MAX`）、解析、`normalize()`，再經過 `applyGuards()`。原則是寧可多刪，檢查不過的欄位只會被清空或拿掉。
- 檢查用的小工具在 `src/grounding.js`（純函式，不呼叫 AI）：
  - 數字、中文數字寫的事實、評價、得獎、保證這類查證不了的說法，客戶自己寫過才可以出現（`violations()`）。沒有單位的價錢（「價三百」「NT 三百」）也算。
  - 看起來像網域的字（`名稱.結尾`，點寫成「。」「[.]」「dot」也算）與三個字母以上的外文詞（含西里爾、希臘字母），客戶自己寫過才可以出現；例外只有 `COMMON_WORDS`（`line`、`email`、`wifi`），清單要短。
  - 品項名稱至少要有連續兩個字是客戶寫過的（`sharesWords()`）；資訊列的值要是客戶的原文（`literal()`）。
  - 看起來像聯絡方式、地址、時間的字一律不准出現在 AI 寫的文案裡（`contactLike()`、`addressLike()`、`hoursLike()`），就算客戶的介紹裡有寫；這三種只能來自客戶填的欄位。
  - `contactLike()` 也認沒有冒號的帳號（「加賴 abc123」「IG alley.coffee」；LINE Pay、IG Story 這類功能名稱不算）與用中文數字寫的電話（連續七個以上，可以和阿拉伯數字混著寫）。
  - 名稱對不到客戶寫的字時，改用他的第一句話。
- 客戶的話用 `<<<`、`>>>` 包起來交給模型，話裡自己的這兩個記號先換掉；聯絡方式、地址、時間不交給模型，照片也不由模型決定。
- 評測：`node scripts/eval-ai.mjs --dry` 現在就能跑（假的模型，不連網路；假的模型故意寫得很糟，報告裡有幾列不及格是正常的）。跑真的模型要 `CLOUDFLARE_ACCOUNT_ID` 與 `CLOUDFLARE_API_TOKEN` 兩個環境變數，步驟寫在那個檔案開頭；token 不要寫進任何檔案。
- 打開的步驟（每一步都要先問使用者：要登入 Cloudflare，而且會用到額度）：
  1. `npx wrangler login`，建一個只有 Workers AI 權限的 token，跑 `node scripts/eval-ai.mjs`，看報告。
  2. 把「待實測」的地方（關閉思考的參數、錯誤的樣子、JSON mode）對過一遍。
  3. 在 `wrangler.jsonc` 加上 `"ai": { "binding": "AI" }`。
  4. 確認完成頁的三句說明（`?demo=1`／`own`／`busy`）在真的 AI 失敗時說的是對的。
  5. 先做每日額度與防濫用（見「上線前還沒做的事」），再對外開放。
- `proposeEdit()`（用一句話修改網站）已經寫好並有測試，但**沒有接到任何網址**。要接的時候，把它回傳的內容交給 `src/drafts.js` 的 `saveDraft()`（和表單同一條路：草稿 → 預覽 → 發布），不要另外寫存檔。
- `proposeEdit()` 改資訊列時，放上去的不是模型抄的字，而是從客戶那句話裡找回來的原文（`quoteFrom()`）：少抄一碼的電話補回整串；聯絡方式前後要是完整的一段（`a@b.co?bcc=x` 這種黏著別的東西的不改）；找不到就不改。

## 客戶自己修改網站

建立者（`ownsSite()`，認領 Cookie）在完成頁按「修改網站內容」。沒有登入、沒有帳號；之前做到一半的登入版在 commit `504b9a3`，沒有沿用。整個流程沒有腳本。

- 檔案：`src/drafts.js`（草稿、發布、放棄、回到上一版）、`src/versions.js`（共用的 SQL）、`src/edit.js`（內容 ↔ 表單欄位、「這次改了什麼」）、`src/edit-pages.js`（頁面）、`src/edit-routes.js`（網址）。資料表在 `migrations/0003_drafts.sql`。
- 網址（後台的網域）。每一個都先確認是建立者才往下做、才讀內容；不是的話一律同一頁 403（`deniedPage()`），不管有沒有這個網站。POST 一樣先過 `sameOrigin()`，成功後都是 303。
  - `GET /edit/<名稱>`：表單（有草稿就接著改）。`POST`：存成草稿 → `…/review`。
  - `GET /edit/<名稱>/review`：「這次改了什麼」（`describeChanges()`：草稿和公開那一版逐欄比較）、看預覽、發布、繼續修改、放棄。
  - `GET /edit/<名稱>/preview`：轉到客戶網域上的預覽網址。不改任何資料，所以是一般的連結。
  - `POST /edit/<名稱>/publish`（欄位 `at`：那一頁看到的草稿時間，要對得上）、`POST …/discard`、`POST …/restore`（欄位 `live`、`prev`：那一頁看到的兩個版號，要對得上，連按兩次不會又換回去）。
- 客戶可以改的：`normalize()` 收的每一個文字欄位、配色（只有這個版型的清單）、品項的小圖示（清單）、特色／品項／資訊列的增減與順序、提醒清單（只能拿掉）。**不能改的：版型、照片、任何版面。**
- `saveDraft()` 是存草稿唯一的路：套用修改（整份，或 `patch: true` 只給要改的欄位）→ `guard()`（版型、封面／故事／相簿的照片一律沿用原本的；品項的照片只能是原本某個品項的那一張，每張最多用一次；`missing` 只能變少）→ `normalize()` → 寫進 `drafts`。和公開的一模一樣就不留草稿。
- 表單沒有任何照片的欄位。品項的照片跟著「第幾格」走（`parseFields()` 從表單畫出來時的那份內容拿），所以表單要帶 `basis`（`basisOf()`：公開的版號＋草稿的時間）；對不上（別的分頁又存過）就不存，409，畫出最新的表單。
- 清單的每一格都有欄位（品項 6、特色 3、資訊 6）：空的 = 沒有這一項；「排在第幾個」的下拉選單決定順序（`arrange()`）；勾「拿掉這一項」也可以。空的格子收在 `<details>` 的「＋ 加一項」裡。
- 表單 → `normalize()` 必須不改變原本的內容（原樣送回 = 沒有草稿）。新增欄位時，`toFields()`、`parseFields()`、`editPage()`、`describeChanges()` 一起改，並讓 `tests/edit.test.js` 的 `rich()` 帶到那個欄位。個人作品版型不顯示金句，表單用隱藏欄位原樣帶著。
- 不合的內容不會默默改掉：太長（說出哪一欄、上限、現在幾個字）、少了名稱或主標題、一列只填一半 → 400，退回表單，打的字都留著（`errors`）。夾了看不見的字元 → 拿掉後照存，但在 review 頁說明（`?note=cleaned`）。上限來自 `src/content.js` 的 `LIMITS`（`normalize()` 用的同一份）。
- 預覽：在**客戶的網域** `GET /_z/preview/<鑰匙>`，和公開的網站用同一個 `siteBody()`，多一條「預覽，還沒發布」與回後台的連結（網址我們自己組；不放表單）。`Cache-Control: no-store`、`X-Robots-Tag: noindex, nofollow`、CSP 和公開的網站一樣、`Referrer-Policy: no-referrer`。
  - 鑰匙 = SHA-256(認領密鑰 + 每次存檔換一次的 `salt`)，256 位元（`previewToken()`）；資料庫只存鑰匙的雜湊。再存一次、發布、放棄，舊的網址都失效。
  - 為什麼不用 POST 轉過去：後台頁面的 CSP 是 `form-action 'self'`，Chrome 會擋掉表單送出後轉到別的網域。所以鑰匙要能由後台重新算出來，「看預覽」才可以是連結。
- 發布（`publishDraft()`）：新的一版、公開它、原本公開的變成上一版、刪草稿、`prune()`、`sweep()`，同一個 `batch`。草稿記著自己照哪一版改的（`base_version`）；公開的已經不是那一版（`stale`）就不發布、說明原因，只能放棄。正常操作走不到（有草稿時照片與回到上一版都被擋），這是最後一道檢查。
- 回到上一版（`restorePrevious()`）：`live_version` 和 `prev_version` 對調，再按一次就換回來；有草稿時不行（409）。兩版的照片都留著；萬一少了，把那個位置清空、當成新的一版發布，不會出現破圖。完成頁寫出上一版是什麼時候發布的（`when()`，台灣時間）。
- 認領 Cookie 與 `sites.claim_hash` 是唯一的身分證明：Cookie 不見了（換瀏覽器、清除資料）就不能再改。

## 上線前還沒做的事

- 打開 AI（步驟見「AI（還沒打開）」），並做 AI 的每日額度與防濫用：免費額度每天 10,000 neurons，用完之後所有人都只會拿到「只用客戶自己寫的字」的網站。
- 照片改放 R2（現在放在 D1，免費資料庫總共 500 MB）。
- 修改網站只認建立時的那個瀏覽器：換手機、清掉 Cookie 就不能再改。要不要加登入或「把修改權帶到別的裝置」。
- 換掉、拿掉的照片會留到下一次發布（給「回到上一版」用）：確認這樣可以，並寫進隱私說明；或加一顆「現在就刪除」。
- 過期的草稿（`stale`）現在只能放棄重改；之後有別的方式會改到公開的那一版（對話修改、後台下架）時，要做「把草稿接到新的那一版上」。
- 在真的 Cloudflare 上量測上傳的 CPU 時間（免費方案 10ms）。
- 繁體中文與用語檢查：AI 寫出來的字（簡體字、對岸用語）與介面上的字都要看過。
- 防濫用：每個來源與全站的數量上限、驗證碼、不能放網址或冒用品牌的內容規則。
- 檢舉與下架，以及 Cloudflare 要求的「收到檢舉 24 小時內回覆」的聯絡信箱。
- 使用條款與隱私說明。
- 開啟 Always Use HTTPS 與 HSTS。
- Google Fonts 會把訪客 IP 傳給 Google：寫進隱私說明，或改成自己放字型。
- 分享連結的預覽圖（現在沒有 `og:image`）。
- 把代管網域登記到 Public Suffix List，讓瀏覽器把每個客戶的子網域當成不同網站。
- 客戶自己的網域（付費版）。
