import { TEMPLATES } from "./content.js";
import { escape, page } from "./html.js";
import { CONTACT_MAX, EXTRA_MAX, GALLERY_MAX, PHOTO_MAX, PHOTOS_PER_SITE, PROMPT_MAX } from "./limits.js";
import { THEME } from "./site-css.js";
import { siteBody } from "./site-html.js";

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
<label for="prompt">你要做什麼網站？</label>
<textarea id="prompt" name="prompt" required maxlength="${PROMPT_MAX}" placeholder="例如：小巷咖啡，在台南巷子裡賣手沖咖啡和自己烤的司康、肉桂捲，週一公休。">${escape(prompt)}</textarea>
<p class="muted small hint">寫出名字、在做什麼、想讓客人知道的事。</p>
<label for="contact">客人怎麼聯絡你？<span class="muted small">（可以先不填）</span></label>
<input id="contact" name="contact" maxlength="${CONTACT_MAX}" value="${escape(contact)}" placeholder="例如：0912-345-678，或 IG：@alleycoffee">
<p class="muted small hint">只填一種：電話、Email、「IG：@帳號」或「LINE：帳號」，網站上會變成可以直接點的按鈕。</p>
<details${address || hours ? " open" : ""}>
<summary>想多填一點（可以跳過）</summary>
<p class="muted small hint">這兩項只會照你寫的放上網站，我們不會自己編。</p>
<label for="address">地址或地區</label>
<input id="address" name="address" maxlength="${EXTRA_MAX}" value="${escape(address)}" placeholder="例如：台南市中西區，或 只服務大台北">
<label for="hours">營業／服務時間</label>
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
`;

const placed = (ref) => (ref.startsWith("upload:") ? "（已經有照片，會換成新的）" : "");

// 「放上自己的照片」的表單，只給建立網站的那個瀏覽器。沒有腳本也能用（小的照片直接送出）；
// 有腳本時 /_z/upload.js 會先把太大的照片縮小。品項的名稱是客戶的字，一樣經過 escape()。
function photoForm({ slug, content, photos, simulated }) {
  const left = Math.max(0, PHOTOS_PER_SITE - photos);
  const options = [
    `<option value="hero">封面照片${placed(content.photos.hero)}</option>`,
    `<option value="story">關於區塊的照片${placed(content.photos.story)}</option>`,
    `<option value="gallery"${content.photos.gallery.length >= GALLERY_MAX ? " disabled" : ""}>相簿（作品或店內照片）（${content.photos.gallery.length}／${GALLERY_MAX}）</option>`,
    ...content.items.list.map((item, index) => `<option value="item-${index}">品項「${escape(item.name)}」的照片${placed(item.photo)}</option>`),
  ].join("\n");
  const size = `${Math.round(PHOTO_MAX / 100_000) / 10} MB`;
  return `<div class="todo">
<h2>放上自己的照片</h2>
<p class="muted small">照片會馬上出現在網站上。這個網站還可以再放 ${left} 張（最多 ${PHOTOS_PER_SITE} 張，換掉的也算）。</p>
${
  left
    ? `<form method="post" action="/done/${slug}/photo${simulated ? "?demo=1" : ""}" enctype="multipart/form-data" data-photo-form>
<label for="slot">要放在哪裡？</label>
<select id="slot" name="slot">
${options}
</select>
<label for="photo">選一張照片</label>
<input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required>
<p class="muted small hint">可以用 JPEG、PNG 或 WebP，一張最大 ${size}。手機拍的照片通常比較大，我們會先在你的瀏覽器裡縮小再上傳；如果還是太大，請先自己縮小。照片裡的拍攝地點、手機型號等資訊，存檔前都會拿掉。請只放你自己拍的、或有權使用的照片。</p>
<button type="submit">放上照片</button>
</form>`
    : ""
}
</div>`;
}

// owner：這個瀏覽器是不是建立網站的那一個。不是的話只顯示網址，不顯示還沒提供的資料，也沒有照片表單。
// slug、photos（已經上傳幾張）：有給 slug 才顯示照片表單。error：上傳失敗時的說明。
export function donePage({ content, url, simulated, owner = false, slug = "", photos = 0, error = "", status = 200 }) {
  const upload = owner && Boolean(slug);
  const response = page({
    status,
    form: true,
    title: "網站上線了｜ZeroToLive",
    // 只有照片表單需要這一支腳本（縮小太大的照片），而且只能是後台自己網域下的檔案。
    head: upload ? `<script src="/_z/upload.js" defer></script>` : "",
    body: `<main>
<h1>網站上線了</h1>
${simulated ? `<p class="note small">試用版：AI 還沒接上。現在網站上的店名和文案是事先寫好的範例，不是照你寫的話產生的。</p>` : ""}
<p class="muted">「${escape(content.name)}」的網站做好了（${TEMPLATES[content.template].label}版型）。網址在下面，現在就能打開，也可以直接傳給別人。</p>
<a class="address" href="${escape(url)}">${escape(url)}</a>
<a class="button" href="${escape(url)}">打開我的網站</a>
${error ? `<p class="error" role="alert">${escape(error)}</p>` : ""}
${upload ? photoForm({ slug, content, photos, simulated }) : ""}
${
  owner && content.missing.length
    ? `<div class="todo">
<h2>網站上還沒有這些</h2>
<p class="muted small">這些資料你還沒告訴我們，我們不會自己編，所以網站上先不放。</p>
<ul>${content.missing.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>
<p class="muted small later">修改網站的功能還在做，現在還不能補。做好之後，你就能在這裡把它們加上去。</p>
</div>`
    : ""
}
</main>`,
  });
  // 這一頁（而且只有建立者看到的這一頁）多開放「自己網域下的腳本」，其他頁面與客戶的網站維持完全沒有腳本。
  if (upload) response.headers.set("content-security-policy", `${response.headers.get("content-security-policy")}; script-src 'self'`);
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
  return page({ site: true, fonts: content.template !== "service", title, description, head, body: siteBody(content, home) });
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

export function notFound() {
  return page({
    status: 404,
    title: "找不到這個網站",
    body: `<main><h1>找不到這個網站</h1><p class="muted">網址可能打錯了。</p></main>`,
  });
}
