// 所有使用者輸入都經過 escape 才放進 HTML；頁面不含任何腳本，CSP 也不允許。
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy":
    "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

// title 與 body 由呼叫端負責 escape。
export function page({ title, body, status = 200 }) {
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/_z/style.css">
</head>
<body>
${body}
</body>
</html>`;
  return new Response(html, { status, headers: HEADERS });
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
.site header{background:#ecfdf5;border-bottom:1px solid #d1fae5}
.site header div{max-width:40rem;margin:0 auto;padding:5rem 1.25rem 4rem}
.site header h1{font-size:2.75rem;margin:0}
.site main{padding-top:3rem}
.site .about{white-space:pre-wrap;font-size:1.125rem}
footer{max-width:40rem;margin:0 auto;padding:2rem 1.25rem;border-top:1px solid #e4e4e7}
footer a{color:inherit}
`;
