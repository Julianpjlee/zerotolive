import { generate } from "./generate.js";
import { STYLE, STYLE_EXTRA, STYLE_TODO } from "./html.js";
import { readCookie, readForm, redirect, sameOrigin } from "./http.js";
import { CONTACT_MAX, EXTRA_MAX, PROMPT_MAX } from "./limits.js";
import * as pages from "./pages.js";
import { SITE_CSS } from "./site-css.js";
import { createSite, liveSite, ownsSite, SLUG } from "./sites.js";

const css = (body) =>
  new Response(body, {
    headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" },
  });

async function create(request, env) {
  const data = await readForm(request);
  if (!data) return pages.createPage({ error: "送出的內容太長或格式不對，請再試一次。" }, 400);
  const line = (value) =>
    String(value ?? "")
      .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const prompt = line(data.get("prompt"));
  const contact = line(data.get("contact"));
  const address = line(data.get("address"));
  const hours = line(data.get("hours"));
  const filled = { prompt, contact, address, hours };
  if (!prompt) return pages.createPage({ ...filled, error: "請先寫一兩句話，告訴我們你要做什麼網站。" }, 400);
  for (const [value, max, label] of [
    [prompt, PROMPT_MAX, "介紹"],
    [contact, CONTACT_MAX, "聯絡方式"],
    [address, EXTRA_MAX, "地址或地區"],
    [hours, EXTRA_MAX, "營業／服務時間"],
  ]) {
    const length = [...value].length;
    if (length > max) return pages.createPage({ ...filled, error: `${label}最多 ${max} 個字，現在是 ${length} 個字。` }, 400);
  }

  const { content, simulated } = await generate(env, filled);
  if (!content) return pages.createPage({ ...filled, error: "這次沒有做成功，請換個說法再試一次。" }, 502);
  const created = await createSite(env, content);
  if (!created) return pages.createPage({ ...filled, error: "現在太忙了，請稍後再試一次。" }, 503);
  return redirect(`/done/${created.slug}${simulated ? "?demo=1" : ""}`, [created.claimCookie]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = env.BASE_DOMAIN.toLowerCase();
    const host = url.host.toLowerCase();
    const home = `${url.protocol}//${base}`;
    const { pathname } = url;
    const method = request.method === "HEAD" ? "GET" : request.method;

    if (pathname === "/_z/style.css") return css(STYLE + STYLE_EXTRA + STYLE_TODO);
    if (pathname === "/_z/site.css") return css(SITE_CSS);

    if (host !== base) {
      // 只接受「名稱.BASE_DOMAIN」這一層，其餘一律當作找不到。客戶的網站只有讀取，沒有任何表單或登入。
      const slug = host.endsWith(`.${base}`) ? host.slice(0, -base.length - 1) : "";
      if (!SLUG.test(slug) || (pathname !== "/" && pathname !== "/_z/icon.svg")) return pages.notFound();
      if (method !== "GET") return new Response(null, { status: 405 });
      const content = await liveSite(env, slug);
      if (!content) return pages.notFound();
      return pathname === "/" ? pages.sitePage(content, home) : pages.siteIcon(content);
    }

    if (method !== "GET" && method !== "POST") return new Response(null, { status: 405 });
    if (method === "POST" && !sameOrigin(request, home)) return new Response(null, { status: 403 });

    if (pathname === "/") return method === "GET" ? pages.createPage() : create(request, env);

    const done = /^\/done\/([a-z0-9-]{1,40})$/.exec(pathname);
    if (done && method === "GET") {
      const content = await liveSite(env, done[1]);
      if (!content) return pages.notFound();
      // 「還沒提供的資料」只給建立這個網站的瀏覽器看；別人拿到完成頁的網址只看得到網站網址。
      const owner = await ownsSite(env, done[1], readCookie(request, `__Host-claim-${done[1]}`));
      return pages.donePage({ content, url: `${url.protocol}//${done[1]}.${base}/`, simulated: url.searchParams.has("demo"), owner });
    }
    return pages.notFound();
  },
};
