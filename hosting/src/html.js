import { AXES } from "./look.js";

// 所有使用者輸入都經過 escape 才放進 HTML；頁面不含任何腳本，CSP 也不允許。
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

// 字體用 Google Fonts（中文字體太大，無法自己放）：每一種字體搭配用哪幾個字體寫在 src/look.js 的 AXES.type，
// 網址只由那裡寫死的字串組出來。除此之外不載入任何外部資源，也不允許腳本。
const fontsUrl = (type) => `https://fonts.googleapis.com/css2?${AXES.type[type].fonts}&display=swap`;
const POLICY =
  "default-src 'none'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": POLICY,
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

// title、description、head 與 body 由呼叫端負責 escape。
// site：客戶的網站才給，值是 { type, css }：字體的搭配（AXES.type 裡有的才算）與樣式的網址（src/site-css.js 的 siteCssPath()，
// 網址跟著樣子與樣式的內容走，換了樣子就是另一個網址）。載入那一組字體與樣式，
// 以及自己網域下的小圖示（所以多開 img-src 'self'）。
// form：後台自己的頁面（表單、完成頁）。這些頁面送出表單時要帶真正的 Origin，所以 Referrer-Policy 是 same-origin；
// 客戶的網站維持 no-referrer。
export function page({ title, description = "", head = "", body, status = 200, site = "", form = false }) {
  site = site && typeof site === "object" && Object.hasOwn(AXES.type, site.type) && /^\/_z\/site-[a-z.]+\.[a-z0-9]+\.css$/.test(site.css) ? site : null;
  const styles = site
    ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="${fontsUrl(site.type)}">\n<link rel="stylesheet" href="${site.css}">\n<link rel="icon" href="/_z/icon.svg" type="image/svg+xml">`
    : `<link rel="stylesheet" href="/_z/style.css">`;
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${description ? `<meta name="description" content="${description}">` : ""}
${head}
${styles}
</head>
<body>
${body}
</body>
</html>`;
  const headers = { ...HEADERS };
  if (site) headers["content-security-policy"] = `${POLICY}; img-src 'self'`;
  if (form) headers["referrer-policy"] = "same-origin";
  return new Response(html, { status, headers });
}

export const STYLE = `
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;color:#18181b;background:#fff;line-height:1.7}
main{max-width:40rem;margin:0 auto;padding:4rem 1.25rem}
h1{font-size:2.25rem;line-height:1.25;margin:0 0 1rem;letter-spacing:-.01em}
p{margin:0 0 1rem}
.muted{color:#71717a}
.small{font-size:.875rem}
label{display:block;font-weight:600;margin:1.5rem 0 .5rem}
input,textarea{width:100%;font:inherit;padding:.75rem .875rem;border:1px solid #d4d4d8;border-radius:.75rem;background:#fff}
textarea{min-height:9rem;resize:vertical}
input:focus,textarea:focus{outline:3px solid #a7f3d0;border-color:#047857}
button,.button{display:inline-block;margin-top:1.75rem;width:100%;font:inherit;font-weight:600;font-size:1.125rem;text-align:center;text-decoration:none;color:#fff;background:#047857;border:0;border-radius:.75rem;padding:1rem;cursor:pointer}
button:hover,.button:hover{background:#065f46}
.error{margin-top:1.5rem;padding:.75rem 1rem;border-radius:.75rem;background:#fef2f2;color:#b91c1c}
.address{display:block;margin:1.5rem 0 0;padding:1rem;border:1px solid #d4d4d8;border-radius:.75rem;font-size:1.125rem;font-weight:600;word-break:break-all;color:#047857}
`;

export const STYLE_EXTRA = `
.center{text-align:center;margin-top:1.5rem}
.secondary,.button.secondary{background:#fff;color:#047857;border:1px solid #047857;margin-top:.75rem}
.secondary:hover,.button.secondary:hover{background:#ecfdf5}
.notice{margin-top:1.5rem;padding:.75rem 1rem;border-radius:.75rem;background:#ecfdf5;color:#065f46}
.divider{margin-top:2.5rem;padding-top:1.5rem;border-top:1px solid #e4e4e7}
.divider button{margin-top:.5rem}
button.link{background:none;color:#71717a;font-size:.875rem;font-weight:400;text-decoration:underline;margin-top:1.5rem;padding:.5rem}
button.link:hover{background:none;color:#18181b}
.list{list-style:none;padding:0;margin:1.5rem 0}
.list li{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:1rem 0;border-bottom:1px solid #e4e4e7}
.list a{word-break:break-all}
.chip,button.chip{display:inline-block;width:auto;margin:0;padding:.5rem 1.25rem;font-size:1rem;font-weight:600;border-radius:999px;border:1px solid #047857;background:#fff;color:#047857;text-decoration:none;white-space:nowrap}
button.chip.primary{background:#047857;color:#fff}
.bar{position:sticky;top:0;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.75rem;padding:.75rem 1.25rem;background:#fffbeb;border-bottom:1px solid #fde68a}
.bar p{margin:0}
.actions{display:flex;gap:.5rem}
`;

export const STYLE_TODO = `
.hint{margin-top:.5rem}
.todo{margin-top:2.5rem;padding:1.5rem;border:1px solid #e4e4e7;border-radius:.75rem}
.todo h2{font-size:1.125rem;margin:0 0 .25rem}
.todo ul{margin:.75rem 0 0;padding-left:1.25rem}
.todo li{margin:.25rem 0}
.todo .later{margin:1rem 0 0}
.note{margin:.75rem 0 1.25rem;padding:.625rem .875rem;border-radius:.5rem;background:#f4f4f5;color:#52525b}
details{margin-top:1.75rem;border:1px solid #e4e4e7;border-radius:.75rem;padding:0 1rem}
summary{padding:.875rem 0;font-weight:600;cursor:pointer}
summary:focus-visible{outline:3px solid #a7f3d0;outline-offset:2px;border-radius:.25rem}
details label{margin-top:.5rem}
details label+input{margin-bottom:1rem}
details .hint{margin:0 0 .75rem}
`;
