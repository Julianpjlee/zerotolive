import { TEMPLATES } from "./content.js";
import { when } from "./edit-pages.js";
import { escape, page } from "./html.js";
import { CONTACT_MAX, EXTRA_MAX, GALLERY_MAX, PHOTO_MAX, PHOTOS_PER_SITE, PHOTOS_SITE_BYTES, PROMPT_MAX } from "./limits.js";
import { photoSlots } from "./photos.js";
import { describe } from "./look.js";
import { THEME } from "./palettes.js";
import { siteCssPath } from "./site-css.js";
import { siteBody } from "./site-html.js";
import { STOCK } from "./stock.js";

export function createPage({ prompt = "", contact = "", address = "", hours = "", error = "" } = {}, status = 200) {
  return page({
    status,
    form: true,
    title: "免費做一個網站｜ZeroToLive",
    body: `<main>
<h1>說一兩句話，網站就上線</h1>
<p class="muted">不用註冊。按下「生成」，就會拿到一個完整的網站和網址。</p>
${error ? `<p class="error" role="alert">${escape(error)}</p>` : ""}
<form method="post" action="/">
<label for="prompt">你要做什麼網站？<span class="limit">最多 ${PROMPT_MAX} 個字</span></label>
<textarea id="prompt" name="prompt" required maxlength="${PROMPT_MAX}" placeholder="例如：小巷咖啡，在台南巷子裡賣手沖咖啡和自己烤的司康、肉桂捲，週一公休。">${escape(prompt)}</textarea>
<p class="muted small hint">寫出名字、在做什麼、想讓客人知道的事。</p>
<label for="contact">客人怎麼聯絡你？<span class="muted small">（可以先不填）</span><span class="limit">最多 ${CONTACT_MAX} 個字</span></label>
<input id="contact" name="contact" maxlength="${CONTACT_MAX}" value="${escape(contact)}" placeholder="例如：0912-345-678，或 IG：@alleycoffee">
<p class="muted small hint">只填一種：電話、Email、「IG：@帳號」或「LINE：帳號」，網站上會變成可以直接點的按鈕。</p>
<details${address || hours ? " open" : ""}>
<summary>想多填一點（可以跳過）</summary>
<p class="muted small hint">這兩項只會照你寫的放上網站，我們不會自己編。</p>
<label for="address">地址或地區<span class="limit">最多 ${EXTRA_MAX} 個字</span></label>
<input id="address" name="address" maxlength="${EXTRA_MAX}" value="${escape(address)}" placeholder="例如：台南市中西區，或 只服務大台北">
<label for="hours">營業／服務時間<span class="limit">最多 ${EXTRA_MAX} 個字</span></label>
<input id="hours" name="hours" maxlength="${EXTRA_MAX}" value="${escape(hours)}" placeholder="例如：週二到週日 10:00–18:00">
</details>
<button type="submit">生成</button>
</form>
</main>`,
  });
}

// 完成頁多出來的樣式（照片表單）。和其他樣式一起放在 /_z/style.css。
export const STYLE_PHOTO = `
select,input[type=file]{width:100%;font:inherit;padding:.75rem .875rem;border:1px solid #d4d4d8;border-radius:.75rem;background:#fff}
select:focus,input[type=file]:focus{outline:3px solid #a7f3d0;border-color:#047857}
.todo form label:first-of-type{margin-top:1rem}
.todo form button{margin-top:1.25rem}
.todo form button:disabled{opacity:.6;cursor:progress}
.todo .error{margin-top:1rem}
.todo h3{font-size:1rem;margin:1.75rem 0 0}
.todo .placed{list-style:none;margin:.5rem 0 0;padding:0}
.todo .placed li{display:flex;justify-content:space-between;align-items:center;gap:1rem;margin:0;padding:.625rem 0;border-bottom:1px solid #e4e4e7}
.todo .placed form{flex:none}
.todo .placed button{width:auto;min-width:4.5rem;min-height:2.75rem;margin:0;padding:.375rem 1rem;font-size:.875rem;color:#b91c1c;background:#fff;border:1px solid #fca5a5;border-radius:999px}
.todo .placed button:hover{background:#fef2f2}
.todo details.more{margin-top:.75rem}
.todo details.more summary{min-height:2.75rem;display:flex;align-items:center;padding:0;font-weight:400;font-size:.875rem;color:#047857}
.todo details.more p{margin:0 0 .875rem}
.notice.did{margin:1.25rem 0 0;font-weight:600}
`;

// 完成頁標題下面那句說明。內容怎麼來的，就老實說哪一句；代號是固定的這幾個，網址上寫別的一律當作沒有。
// - sample：沒有接 AI，用的是事先寫好的範例（試用階段）。
// - own：只用了客戶自己寫的字（沒有接 AI 又對不到範例，或 AI 沒有寫出能用的內容）。
// - busy：AI 當天額度用完或暫時沒有容量，先只用客戶自己寫的字。
export const NOTES = {
  sample: "試用版：AI 還沒接上。現在網站上的店名和文案是事先寫好的範例，不是照你寫的話產生的。",
  own: "這個網站上的字都是你自己寫的那幾句，我們沒有多寫任何內容。",
  busy: "AI 現在忙不過來，所以網站先只用你自己寫的那幾句，我們沒有多寫任何內容。",
};
// 網址上的寫法（?demo=…）。sample 沿用原本的 1。
const NOTE_CODES = { sample: "1", own: "own", busy: "busy" };

// generate() 的 source／reason → 哪一句說明。AI 寫的（source 是 "ai"）沒有說明。
export function noteFor(source, reason) {
  if (source === "sample") return "sample";
  if (source === "fallback") return reason === "quota" || reason === "busy" ? "busy" : "own";
  return "";
}
export const noteQuery = (note) => (Object.hasOwn(NOTE_CODES, note) ? `?demo=${NOTE_CODES[note]}` : "");
export const readNote = (value) => Object.keys(NOTE_CODES).find((note) => NOTE_CODES[note] === value) ?? "";

const megabytes = (bytes) => `${Math.round(bytes / 100_000) / 10} MB`;
const placed = (ref) => (ref ? "（已經有照片，會換成新的）" : "");

// 「放上自己的照片」的表單，只給建立網站的那個瀏覽器。沒有腳本也能用（小的照片直接送出）；
// 有腳本時 /_z/upload.js 會先把太大的照片縮小。品項的名稱是客戶的字，一樣經過 escape()。
// 下面列出現在放著的每一張照片，各有一顆「拿掉」（一般的表單，不需要腳本）。
function photoForm({ slug, content, usage, note, locked }) {
  const query = noteQuery(note);
  const left = Math.max(0, PHOTOS_PER_SITE - usage.count);
  const upload = (ref) => ref.startsWith("upload:");
  const options = [
    `<option value="hero">封面照片${placed(upload(content.photos.hero))}</option>`,
    `<option value="story">關於區塊的照片${placed(upload(content.photos.story))}</option>`,
    `<option value="gallery"${content.photos.gallery.length >= GALLERY_MAX ? " disabled" : ""}>相簿（作品或店內照片）（${content.photos.gallery.length}／${GALLERY_MAX}）</option>`,
    ...content.items.list.map((item, index) => `<option value="item-${index}">品項「${escape(item.name)}」的照片${placed(upload(item.photo))}</option>`),
  ].join("\n");
  const where = (slot) => {
    if (slot === "hero") return "封面照片";
    if (slot === "story") return "關於區塊的照片";
    const index = Number(slot.split("-")[1]);
    return slot.startsWith("gallery-") ? `相簿第 ${index + 1} 張` : `品項「${escape(content.items.list[index].name)}」的照片`;
  };
  // slot 與 was 都是我們自己組的字（位置的代號、通過 normalize() 的照片代號），一樣經過 escape()。
  // 只列出網站上真的看得到的：還沒換成真照片的示意照片（kind 不是 "photo"）網站上不放，這裡也就不列。
  const shown = ({ ref }) => !ref.startsWith("stock:") || STOCK[ref.slice(6)]?.kind === "photo";
  const rows = photoSlots(content)
    .filter(shown)
    .map(
      ({ slot, ref }) => `<li><span>${where(slot)}${ref.startsWith("stock:") ? "<span class=\"muted small\">（示意照片）</span>" : ""}</span>
${locked ? "" : `<form method="post" action="/done/${slug}/photo/remove${query}"><input type="hidden" name="slot" value="${escape(slot)}"><input type="hidden" name="was" value="${escape(ref)}"><button type="submit">拿掉</button></form>`}</li>`,
    )
    .join("\n");
  const list = rows
    ? `<h3>現在放著的照片</h3>
${locked ? "" : `<p class="muted small">拿掉之後，照片馬上從網站上消失（訪客的瀏覽器最多再留一天）。檔案會先留著，這樣按「回到上一版」照片還在；等你下一次修改或換照片，才會真的刪除。示意照片拿掉後不會再自己放回來。</p>`}
<ul class="placed">
${rows}
</ul>`
    : "";
  // 有還沒發布的修改時，先不能動照片：照片是直接改公開的網站，會和那份修改對不上。
  if (locked) {
    return `<div class="todo">
<h2>放上自己的照片</h2>
<p class="muted small">你有一份還沒發布的修改。先把它發布或放棄，再來放照片或拿掉照片。</p>
${list}
</div>`;
  }
  return `<div class="todo">
<h2>放上自己的照片</h2>
<p class="muted small">照片會馬上出現在網站上。這個網站還可以再放 ${left} 張。</p>
<details class="more">
<summary>詳細說明</summary>
<p class="muted small">最多留 ${PHOTOS_PER_SITE} 張、合計 ${megabytes(PHOTOS_SITE_BYTES)}，現在留著 ${usage.count} 張、${megabytes(usage.bytes)}。剛換掉或拿掉的照片會先留著、也算在裡面，這樣「回到上一版」照片還在；等你下一次修改或換照片才會刪除。</p>
</details>
<form method="post" action="/done/${slug}/photo${query}" enctype="multipart/form-data" data-photo-form>
<label for="slot">要放在哪裡？</label>
<select id="slot" name="slot">
${options}
</select>
<label for="photo">選一張照片</label>
<input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required>
<p class="muted small hint">可以用 JPEG、PNG 或 WebP，一張最大 ${megabytes(PHOTO_MAX)}。手機拍的照片通常比較大，我們會先在你的瀏覽器裡縮小再上傳；如果還是太大，請先自己縮小。存檔前會移除拍攝地點、裝置等隱藏資訊。請只放你自己拍的、或有權使用的照片。</p>
<button type="submit">放上照片</button>
</form>
${list}
</div>`;
}

// 「修改網站」：只給建立者。沒有草稿時是一顆「修改網站內容」；有草稿時帶去「這次改了什麼」。
// 有上一版而且沒有草稿時，多一顆「回到上一版」（一般的表單）。live、prev 是版號，draft、liveAt、prev.at 是時間，都是數字。
// 版號只會往上加，所以「公開的版號比上一版小」只有一種可能：剛剛按過「回到上一版」（兩版對調了）。
// 這時候那顆按鈕做的事是「換回剛才那一版」，就照實這樣寫；兩版各是什麼時候發布的都寫出來。
function editBox({ slug, versions }) {
  const { live, prev, draft } = versions;
  const swapped = Boolean(prev) && live < prev.version;
  const back = swapped ? "換回剛才那一版" : "回到上一版";
  const now = versions.liveAt ? `現在網站上的是 ${when(versions.liveAt)} 發布的那一版。` : "";
  return `<div class="todo">
<h2>修改網站</h2>
${
  draft
    ? `<p class="muted small">你有一份還沒發布的修改（${when(draft.at)} 存的）。訪客現在看到的還是原本的網站。</p>
<a class="button" href="/edit/${slug}/review">看改了什麼，決定要不要發布</a>
<a class="button secondary" href="/edit/${slug}">繼續修改</a>`
    : `<p class="muted small">名稱、文字、${escape(versions.items)}、聯絡資訊、配色都可以改。改完先看預覽，按「發布」才會換到網站上。</p>
<a class="button" href="/edit/${slug}">修改網站內容</a>`
}
${
  prev && !draft
    ? `<h3>${back}</h3>
<p class="muted small">${now}${swapped ? "剛才那一版" : "上一版"}是 ${when(prev.at)} 發布的。按下去，網站馬上換回那一版；想再換回來，再按一次就好。</p>
<form method="post" action="/edit/${slug}/restore"><input type="hidden" name="live" value="${live}"><input type="hidden" name="prev" value="${prev.version}"><button class="secondary" type="submit">${back}</button></form>`
    : ""
}
</div>`;
}

// 做完一件事轉回完成頁時，最上面的那句話。代號是固定的這幾個，放在只顯示一次的 Cookie 裡
// （src/http.js 的 flashCookie()，不放在網址上：網址誰都可以寫）；Cookie 裡寫別的一律當作沒有。
export const DID = {
  published: "發布了，網站已經換成新的內容。",
  discarded: "那份修改已經放棄，網站沒有變。",
  restored: "網站已經換成另一版了。想換回來，下面「修改網站」裡有一顆按鈕可以換。",
  same: "內容和現在的網站一模一樣，所以沒有存。",
};

// owner：這個瀏覽器是不是建立網站的那一個。不是的話只顯示網址，不顯示還沒提供的資料，也沒有照片表單。
// slug、usage（{ count, bytes }：現在用了幾張、多少位元組）：有給 slug 才顯示照片表單。error：上傳失敗時的說明。
// note：標題下面的說明是哪一句（NOTES 的代號）。simulated 是舊的寫法，等於 note: "sample"。
// versions（只有建立者）：{ live（版號）, liveAt（公開那一版的發布時間）, prev: { version, at } | null, draft: { at } | null, items（這個版型怎麼叫品項） }。
// did：剛做完的事（DID 的代號），只給建立者看。
export function donePage({ content, url, note = "", simulated = false, owner = false, slug = "", usage = { count: 0, bytes: 0 }, error = "", status = 200, versions = null, did = "" }) {
  const upload = owner && Boolean(slug);
  const locked = Boolean(versions?.draft);
  const which = Object.hasOwn(NOTES, note) ? note : simulated ? "sample" : "";
  const response = page({
    status,
    form: true,
    title: "網站上線了｜ZeroToLive",
    // 只有照片表單需要這一支腳本（縮小太大的照片），而且只能是後台自己網域下的檔案。
    // 有草稿時沒有上傳表單，也就不載入腳本。
    head: upload && !locked ? `<script src="/_z/upload.js" defer></script>` : "",
    body: `<main>
<h1>網站上線了</h1>
${which ? `<p class="note small">${NOTES[which]}</p>` : ""}
<p class="muted">「${escape(content.name)}」的網站做好了（${TEMPLATES[content.template].label}版型，樣子是「${describe(content.look, content.palette)}」）。網址在下面，現在就能打開，也可以直接傳給別人。</p>
${owner && Object.hasOwn(DID, did) ? `<p class="notice did" role="status">${DID[did]}</p>` : ""}
<a class="address" href="${escape(url)}">${escape(url)}</a>
<a class="button" href="${escape(url)}">打開我的網站</a>
${error ? `<p class="error" role="alert">${escape(error)}</p>` : ""}
${upload && versions ? editBox({ slug, versions }) : ""}
${upload ? photoForm({ slug, content, usage, note: which, locked }) : ""}
${
  owner && content.missing.length
    ? `<div class="todo">
<h2>網站上還沒有這些</h2>
<p class="muted small">這些資料你還沒告訴我們，我們不會自己編，所以網站上先不放。</p>
<ul>${content.missing.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>
<p class="muted small later">${versions ? "要補上的話，按上面的「修改網站內容」。" : "要補上的話，請用建立這個網站的瀏覽器打開這一頁。"}</p>
</div>`
    : ""
}
</main>`,
  });
  // 這一頁（而且只有建立者看到的這一頁）多開放「自己網域下的腳本」，其他頁面與客戶的網站維持完全沒有腳本。
  if (upload && !locked) response.headers.set("content-security-policy", `${response.headers.get("content-security-policy")}; script-src 'self'`);
  return response;
}

export function sitePage(content, home) {
  const title = escape(content.tagline ? `${content.name}｜${content.tagline}` : content.name);
  const description = escape(content.hero.lead || content.tagline);
  // 分享到 LINE、Facebook 時顯示的標題與說明。沒有圖片（我們不放照片），所以不放 og:image。
  const head = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${escape(content.name)}">`,
    `<meta property="og:title" content="${title}">`,
    description ? `<meta property="og:description" content="${description}">` : "",
    `<meta name="theme-color" content="${THEME[content.palette].brand}">`,
  ]
    .filter(Boolean)
    .join("\n");
  return page({ site: { type: content.look.type, css: siteCssPath(content) }, title, description, head, body: siteBody(content, home) });
}

// 草稿的預覽：和公開的網站用同一個 siteBody()，只多一條「預覽，還沒發布」。放在客戶自己的網域、猜不到的網址上。
// - 不留快取、不給搜尋引擎（X-Robots-Tag 與 <meta name="robots">）；CSP 和公開的網站一樣，沒有腳本也沒有表單。
// - 發布、放棄的按鈕不放在這裡（客戶的網域不放表單）：橫條上只有一個回後台的連結，網址是我們自己組的。
// - 這一頁是 no-referrer，所以點出去的連結不會把預覽的網址帶出去。
// - 照片從 /_z/preview/<鑰匙>/photo/<代號> 拿：草稿用到的照片不一定在公開的那一版裡。
export function previewPage(content, home, { slug, token }) {
  const title = escape(content.tagline ? `${content.name}｜${content.tagline}` : content.name);
  const response = page({
    site: { type: content.look.type, css: siteCssPath(content) },
    title: `預覽｜${title}`,
    head: `<meta name="robots" content="noindex, nofollow">\n<meta name="theme-color" content="${THEME[content.palette].brand}">`,
    body: `${siteBody(content, home, { photoBase: `/_z/preview/${token}/photo/` })}
<aside class="preview-bar" aria-label="預覽"><p><strong>預覽，還沒發布</strong><span>訪客現在看到的還是原本的網站。</span></p><a href="${escape(home)}/edit/${slug}/review">回去發布或繼續修改</a></aside>`,
  });
  response.headers.set("x-robots-tag", "noindex, nofollow");
  return response;
}

// 瀏覽器分頁上的小圖示：和頁首一樣，品牌色的底加上名稱的第一個字。網址是固定的，不帶任何客戶的字。
export function siteIcon(content) {
  const { brand, on } = THEME[content.palette];
  const shape = content.template === "service" ? `<rect width="64" height="64" rx="14" fill="${brand}"/>` : `<circle cx="32" cy="32" r="32" fill="${brand}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${shape}<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="${content.template === "service" ? "sans-serif" : "serif"}" font-weight="700" font-size="36" fill="${on}">${escape([...content.name][0] ?? "")}</text></svg>`;
  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=300",
    },
  });
}

// 客戶的網域上，預覽的網址打不開的時候（鑰匙不對、過期、草稿已經發布或放棄、根本沒有這個網站）：一律是這一頁，
// 不說是哪一種，也不放任何網站的內容。連回完成頁的網址是我們用網域上的名稱自己組的。不留快取、不給搜尋引擎。
export function previewGone(home, slug) {
  const response = page({
    status: 404,
    title: "這個預覽已經過期了",
    head: `<meta name="robots" content="noindex, nofollow">`,
    body: `<main><h1>這個預覽已經過期了</h1>
<p>請回到完成頁，從「修改網站」再開一次預覽。你的網站沒有受影響。</p>
<a class="button" href="${escape(home)}/done/${escape(slug)}">回到完成頁</a></main>`,
  });
  response.headers.set("x-robots-tag", "noindex, nofollow");
  return response;
}

export function notFound() {
  return page({
    status: 404,
    title: "找不到這個網站",
    body: `<main><h1>找不到這個網站</h1><p class="muted">網址可能打錯了。</p></main>`,
  });
}
