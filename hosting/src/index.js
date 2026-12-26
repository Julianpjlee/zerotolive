import { currentUser, isMock, safeNext, signIn, signOut } from "./auth.js";
import { STYLE, STYLE_EXTRA } from "./html.js";
import { readForm, redirect, sameOrigin } from "./http.js";
import * as pages from "./pages.js";
import { createSite, liveSite, mySites, ownedSite, publish, readContent, restore, saveDraft, SLUG } from "./sites.js";

async function create(request, env) {
  const data = await readForm(request);
  if (!data) return pages.createPage({ error: "送出的內容太長或格式不對，請再試一次。" }, 400);
  const content = readContent(data);
  if (content.error) return pages.createPage(content, 400);
  const created = await createSite(env, content);
  if (!created) return pages.createPage({ ...content, error: "現在太忙了，請稍後再試一次。" }, 503);
  return redirect(`/done/${created.slug}`, [created.claimCookie]);
}

async function login(request, env) {
  if (!isMock(env)) return pages.loginUnavailablePage();
  const data = await readForm(request);
  const email = String(data?.get("email") ?? "").trim().toLowerCase();
  const next = safeNext(data?.get("next"));
  if (!/^[^\s@]{1,64}@[^\s@]{1,128}$/.test(email)) return pages.mockLoginPage({ next, error: "請填信箱。" }, 400);
  return redirect(next, [await signIn(env, { provider: "mock", subject: email, email })]);
}

// 修改相關的頁面：一定要登入，而且一定要是這個網站的擁有者。
async function edit(request, env, { slug, action, method, siteUrl, notice }) {
  const user = await currentUser(request, env);
  if (!user) return redirect(`/login?next=${encodeURIComponent(`/edit/${slug}`)}`);
  const site = await ownedSite(request, env, slug, user);
  if (!site) return pages.deniedPage();
  const url = siteUrl(slug);

  if (!action && method === "GET") return pages.editPage({ site, url, notice });
  if (method !== "POST") return pages.notFound();

  if (action === "preview") {
    const data = await readForm(request);
    if (!data) return pages.editPage({ site, url, error: "送出的內容太長或格式不對，請再試一次。" }, 400);
    const content = readContent(data);
    if (content.error) return pages.editPage({ site, url, error: content.error, values: content }, 400);
    await saveDraft(env, slug, user, content);
    return pages.previewPage({ slug, draft: content });
  }
  if (action === "publish") {
    return (await publish(env, slug, user)) ? redirect(`/edit/${slug}?done=published`) : redirect(`/edit/${slug}`);
  }
  if (action === "restore") {
    return (await restore(env, slug, user)) ? redirect(`/edit/${slug}?done=restored`) : redirect(`/edit/${slug}`);
  }
  return pages.notFound();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = env.BASE_DOMAIN.toLowerCase();
    const host = url.host.toLowerCase();
    const home = `${url.protocol}//${base}`;
    const siteUrl = (slug) => `${url.protocol}//${slug}.${base}/`;
    const { pathname } = url;
    const method = request.method === "HEAD" ? "GET" : request.method;

    if (pathname === "/_z/style.css") {
      return new Response(STYLE + STYLE_EXTRA, {
        headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" },
      });
    }

    if (host !== base) {
      // 只接受「名稱.BASE_DOMAIN」這一層，其餘一律當作找不到。客戶的網站只有讀取，沒有任何表單或登入。
      const slug = host.endsWith(`.${base}`) ? host.slice(0, -base.length - 1) : "";
      if (!SLUG.test(slug) || pathname !== "/") return pages.notFound();
      if (method !== "GET") return new Response(null, { status: 405 });
      const site = await liveSite(env, slug);
      return site ? pages.sitePage(site, home) : pages.notFound();
    }

    if (method !== "GET" && method !== "POST") return new Response(null, { status: 405 });
    if (method === "POST" && !sameOrigin(request, home)) return new Response(null, { status: 403 });

    if (pathname === "/") return method === "GET" ? pages.createPage() : create(request, env);

    const done = /^\/done\/([a-z0-9-]{1,40})$/.exec(pathname);
    if (done && method === "GET") {
      const site = await liveSite(env, done[1]);
      return site ? pages.donePage({ name: site.name, slug: done[1], url: siteUrl(done[1]) }) : pages.notFound();
    }

    if (pathname === "/login") {
      if (method === "POST") return login(request, env);
      if (!isMock(env)) return pages.loginUnavailablePage();
      return pages.mockLoginPage({ next: safeNext(url.searchParams.get("next")) });
    }
    if (pathname === "/logout" && method === "POST") return redirect("/", [await signOut(request, env)]);

    if (pathname === "/mine" && method === "GET") {
      const user = await currentUser(request, env);
      if (!user) return redirect("/login?next=%2Fmine");
      return pages.minePage({ user, sites: await mySites(env, user), siteUrl });
    }

    const editing = /^\/edit\/([a-z0-9-]{1,40})(?:\/(preview|publish|restore))?$/.exec(pathname);
    if (editing) {
      return edit(request, env, { slug: editing[1], action: editing[2], method, siteUrl, notice: url.searchParams.get("done") });
    }
    return pages.notFound();
  },
};
