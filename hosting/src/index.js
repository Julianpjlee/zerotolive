import { escape, page, STYLE } from "./html.js";

import { ABOUT_MAX, NAME_MAX } from "./limits.js";
const LIVE =
  "SELECT v.name, v.about FROM sites s JOIN site_versions v ON v.slug = s.slug AND v.version = s.live_version WHERE s.slug = ?";
const BODY_MAX = 16 * 1024;
// 去掉容易看錯的字（0/o、1/l/i）。
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function newSlug() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `site-${Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("")}`;
}

// 去掉控制字元與看不見的排版字元，避免用來偽裝內容。
function clean(value, { multiline = false } = {}) {
  const text = String(value ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "");
  return multiline ? text.replace(/\n{3,}/g, "\n\n").trim() : text.replace(/\s+/g, " ").trim();
}

// 只收一般表單，而且先看大小再讀，避免被超大的內容拖垮。
async function readForm(request) {
  if (!/^application\/x-www-form-urlencoded\b/i.test(request.headers.get("content-type") ?? "")) return null;
  if (Number(request.headers.get("content-length") ?? 0) > BODY_MAX) return null;
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > BODY_MAX) return null;
  return new URLSearchParams(new TextDecoder().decode(buffer));
}

function form({ name = "", about = "", error = "" } = {}, status = 200) {
  return page({
    status,
    title: "免費做一個網站｜ZeroToLive",
    body: `<main>
<h1>填兩格，網站就上線</h1>
<p class="muted">不用註冊，按下「生成」就會拿到網址。</p>
${error ? `<p class="error" role="alert">${escape(error)}</p>` : ""}
<form method="post" action="/">
<label for="name">網站名稱</label>
<input id="name" name="name" required maxlength="${NAME_MAX}" value="${escape(name)}" placeholder="例如：小巷咖啡">
<label for="about">簡介</label>
<textarea id="about" name="about" required maxlength="${ABOUT_MAX}" placeholder="介紹一下你的店、你自己，或這個活動。">${escape(about)}</textarea>
<button type="submit">生成</button>
</form>
</main>`,
  });
}

async function create(request, env, origin) {
  const data = await readForm(request);
  if (!data) return form({ error: "送出的內容太長或格式不對，請再試一次。" }, 400);
  const name = clean(data.get("name"));
  const about = clean(data.get("about"), { multiline: true });
  if (!name || !about) return form({ name, about, error: "網站名稱和簡介都要填。" }, 400);
  if ([...name].length > NAME_MAX || [...about].length > ABOUT_MAX) {
    return form({ name, about, error: `網站名稱最多 ${NAME_MAX} 個字，簡介最多 ${ABOUT_MAX} 個字。` }, 400);
  }

  // 名稱是亂數產生的，撞名機率極低；真的撞到就換一個再試。
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const slug = newSlug();
    const now = Date.now();
    // 兩筆一起寫入：撞名時第一筆不會新增，第二筆的條件也就不成立。
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare("INSERT INTO sites (slug, live_version, created_at) VALUES (?, 1, ?) ON CONFLICT (slug) DO NOTHING").bind(slug, now),
      env.DB.prepare(
        "INSERT INTO site_versions (slug, version, name, about, created_at) SELECT ?, 1, ?, ?, ? WHERE changes() = 1",
      ).bind(slug, name, about, now),
    ]);
    if (meta.changes === 1) return Response.redirect(`${origin}/done/${slug}`, 303);
  }
  return form({ name, about, error: "現在太忙了，請稍後再試一次。" }, 503);
}

async function done(env, slug, siteUrl) {
  const site = await env.DB.prepare(LIVE).bind(slug).first();
  if (!site) return notFound();
  const url = siteUrl(slug);
  return page({
    title: "網站上線了｜ZeroToLive",
    body: `<main>
<h1>網站上線了</h1>
<p class="muted">「${escape(site.name)}」的網址在下面，現在就能打開，也可以直接傳給別人。</p>
<a class="address" href="${escape(url)}">${escape(url)}</a>
<a class="button" href="${escape(url)}">打開我的網站</a>
</main>`,
  });
}

function notFound() {
  return page({
    status: 404,
    title: "找不到這個網站",
    body: `<main><h1>找不到這個網站</h1><p class="muted">網址可能打錯了。</p></main>`,
  });
}

async function site(env, slug, home) {
  const found = await env.DB.prepare(LIVE).bind(slug).first();
  if (!found) return notFound();
  return page({
    title: escape(found.name),
    body: `<div class="site">
<header><div><h1>${escape(found.name)}</h1></div></header>
<main><p class="about">${escape(found.about)}</p></main>
</div>
<footer><p class="muted small">用 <a href="${escape(home)}">ZeroToLive</a> 免費建立</p></footer>`,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = env.BASE_DOMAIN.toLowerCase();
    const host = url.host.toLowerCase();
    const home = `${url.protocol}//${base}`;

    if (url.pathname === "/_z/style.css") {
      return new Response(STYLE, {
        headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" },
      });
    }

    if (host !== base) {
      // 只接受「名稱.BASE_DOMAIN」這一層，其餘一律當作找不到。
      const slug = host.endsWith(`.${base}`) ? host.slice(0, -base.length - 1) : "";
      if (!/^[a-z0-9-]{1,40}$/.test(slug) || url.pathname !== "/") return notFound();
      if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });
      return site(env, slug, home);
    }

    if (url.pathname === "/" && request.method === "GET") return form();
    if (url.pathname === "/" && request.method === "POST") {
      // 表單只接受從這個網站自己送出。頁面設了 no-referrer，瀏覽器送來的 Origin 會是 null，
      // 所以主要看瀏覽器自己填、網頁改不了的 Sec-Fetch-Site。
      const from = request.headers.get("sec-fetch-site");
      const origin = request.headers.get("origin");
      if ((from && from !== "same-origin" && from !== "none") || (origin && origin !== "null" && origin !== home)) {
        return new Response(null, { status: 403 });
      }
      return create(request, env, home);
    }
    const match = /^\/done\/([a-z0-9-]{1,40})$/.exec(url.pathname);
    if (match && request.method === "GET") return done(env, match[1], (slug) => `${url.protocol}//${slug}.${base}/`);
    return notFound();
  },
};
