import { readState } from "./drafts.js";
import { WORDS } from "./edit.js";
import { STYLE_EDIT } from "./edit-pages.js";
import { EDIT_PATH, handleEdit, showPreview } from "./edit-routes.js";
import { generate } from "./generate.js";
import { STYLE, STYLE_EXTRA, STYLE_TODO } from "./html.js";
import { readCookie, readFlash, readForm, redirect, sameOrigin, spendFlash } from "./http.js";
import { CONTACT_MAX, EXTRA_MAX, PROMPT_MAX } from "./limits.js";
import * as pages from "./pages.js";
import { PHOTO_ERRORS, PHOTO_ID, photoUsage, receivePhoto, receiveRemoval, servePhoto, UPLOAD_JS } from "./photos.js";
import { siteCssFor } from "./site-css.js";
import { createSite, liveSite, ownsSite, SLUG } from "./sites.js";

const PREVIEW_PATH = /^\/_z\/preview\/([0-9a-f]{64})(?:\/photo\/([0-9a-f]{32}))?$/;

const css = (body, cache = "public, max-age=300") =>
  new Response(body, {
    headers: { "content-type": "text/css; charset=utf-8", "cache-control": cache, "x-content-type-options": "nosniff" },
  });

// 完成頁的小腳本。只有後台的網域送，客戶的網站拿不到。
const script = (body) =>
  new Response(body, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "same-origin",
    },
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

  const { content, source, reason } = await generate(env, filled);
  if (!content) return pages.createPage({ ...filled, error: "這次沒有做成功，請換個說法再試一次。" }, 502);
  const created = await createSite(env, content);
  if (!created) return pages.createPage({ ...filled, error: "現在太忙了，請稍後再試一次。" }, 503);
  return redirect(`/done/${created.slug}${pages.noteQuery(pages.noteFor(source, reason))}`, [created.claimCookie]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = env.BASE_DOMAIN.toLowerCase();
    const host = url.host.toLowerCase();
    const home = `${url.protocol}//${base}`;
    const { pathname } = url;
    const method = request.method === "HEAD" ? "GET" : request.method;

    if (pathname === "/_z/style.css") return css(STYLE + STYLE_EXTRA + STYLE_TODO + pages.STYLE_PHOTO + STYLE_EDIT);
    // 客戶網站的樣式：/_z/site-<樣子的代號>.<雜湊>.css，只靠網址就算得出來（src/site-css.js）。不合規的代號是 404。
    if (pathname.startsWith("/_z/site-")) {
      const sheet = siteCssFor(pathname);
      return sheet ? css(sheet.css, sheet.fresh ? "public, max-age=31536000, immutable" : "public, max-age=300") : pages.notFound();
    }

    if (host !== base) {
      // 只接受「名稱.BASE_DOMAIN」這一層，其餘一律當作找不到。客戶的網站只有讀取，沒有任何表單或登入。
      const slug = host.endsWith(`.${base}`) ? host.slice(0, -base.length - 1) : "";
      // 照片的網址是 /_z/photo/<代號>，只在這個網站自己的照片裡找。
      const photo = pathname.startsWith("/_z/photo/") ? pathname.slice(10) : "";
      // 草稿的預覽：網址上帶一把猜不到的鑰匙（見 src/drafts.js 的 previewToken()）。
      const preview = PREVIEW_PATH.exec(pathname);
      if (!SLUG.test(slug) || (pathname !== "/" && pathname !== "/_z/icon.svg" && !PHOTO_ID.test(photo) && !preview)) return pages.notFound();
      if (method !== "GET") return new Response(null, { status: 405 });
      // 預覽打不開（鑰匙不對、過期、已經發布或放棄）：同一頁說明，不說是哪一種。照片的網址是一般的 404。
      if (preview) return (await showPreview(env, slug, preview[1], preview[2], home)) ?? (preview[2] ? pages.notFound() : pages.previewGone(home, slug));
      if (photo) return (await servePhoto(env, slug, photo)) ?? pages.notFound();
      const content = await liveSite(env, slug);
      if (!content) return pages.notFound();
      return pathname === "/" ? pages.sitePage(content, home) : pages.siteIcon(content);
    }

    if (method !== "GET" && method !== "POST") return new Response(null, { status: 405 });
    if (method === "POST" && !sameOrigin(request, home)) return new Response(null, { status: 403 });

    if (pathname === "/") return method === "GET" ? pages.createPage() : create(request, env);
    if (pathname === "/_z/upload.js" && method === "GET") return script(UPLOAD_JS);

    const done = /^\/done\/([a-z0-9-]{1,40})(\/photo(\/remove)?)?$/.exec(pathname);
    const edit = done ? null : EDIT_PATH.exec(pathname);
    if ((done && (done[2] ? method === "POST" : method === "GET")) || edit) {
      const slug = (done ?? edit)[1];
      // 「還沒提供的資料」、修改與照片的表單只給建立這個網站的瀏覽器；別人拿到完成頁的網址只看得到網站網址。
      const owner = await ownsSite(env, slug, readCookie(request, `__Host-claim-${slug}`));
      // 標題下面那句說明是哪一種，跟著留在網址上。只認固定的幾個代號（pages.readNote），網址上的字不會被放進頁面。
      const note = pages.readNote(url.searchParams.get("demo"));
      const view = { url: `${url.protocol}//${slug}.${base}/`, note, owner, slug };
      // 完成頁。建立者多看到：修改（草稿、上一版）與照片；每次都重新讀，畫出來的一定是最新的。
      const show = async (extra = {}) => {
        const state = await readState(env, slug);
        if (!state) return pages.notFound();
        const { live, prev, draft } = state;
        const versions = owner
          ? { live: live.version, liveAt: live.at, prev: prev && { version: prev.version, at: prev.at }, draft: draft && { at: draft.at }, items: WORDS[live.content.template].items }
          : null;
        return pages.donePage({ ...view, content: live.content, versions, usage: owner ? await photoUsage(env, slug) : undefined, ...extra });
      };
      if (edit) return handleEdit(request, env, { slug, action: edit[2], method, url, base, showDone: show });
      // 剛做完的事（「發布了」……）從只顯示一次的 Cookie 讀，讀到就清掉；只給建立者看。
      if (method === "GET") return spendFlash(request, slug, await show({ did: owner ? readFlash(request, slug, Object.keys(pages.DID)) : "" }));
      if (!(await liveSite(env, slug))) return pages.notFound();

      // 上傳或拿掉照片：不是建立者就不讀內容，直接拒絕。
      const result = !owner ? { error: "owner" } : done[3] ? await receiveRemoval(request, env, slug) : await receivePhoto(request, env, slug);
      if (!result.error) return redirect(`/done/${slug}${pages.noteQuery(note)}`);
      const [status, error] = PHOTO_ERRORS[result.error] ?? PHOTO_ERRORS.form;
      return show({ error, status });
    }
    return pages.notFound();
  },
};
