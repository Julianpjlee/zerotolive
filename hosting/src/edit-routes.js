import { basisOf, discardDraft, previewToken, publishDraft, readState, restorePrevious, saveDraft } from "./drafts.js";
import { describeChanges, parseFields, toFields } from "./edit.js";
import { deniedPage, editPage, reviewPage } from "./edit-pages.js";
import { hash, readCookie, readForm, redirect } from "./http.js";
import { EDIT_BODY_MAX } from "./limits.js";
import * as pages from "./pages.js";
import { servePreviewPhoto } from "./photos.js";
import { ownsSite } from "./sites.js";

// 修改網站的網址（後台的網域）。呼叫前 index.js 已經確認過：方法是 GET 或 POST，POST 通過了 sameOrigin()。
// 每一個網址都先確認是建立者（ownsSite()）才往下做、才讀內容；不是的話一律同一頁 403，不管有沒有這個網站。
//
// GET  /edit/<名稱>           表單（有草稿就接著改）
// POST /edit/<名稱>           存成草稿 → 轉到 review
// GET  /edit/<名稱>/review    這次改了什麼、看預覽、發布、放棄
// GET  /edit/<名稱>/preview   轉到客戶網域上的預覽網址（不改任何資料）
// POST /edit/<名稱>/publish   發布草稿 → 轉回完成頁
// POST /edit/<名稱>/discard   放棄草稿 → 轉回完成頁
// POST /edit/<名稱>/restore   回到上一版 → 轉回完成頁

export const EDIT_PATH = /^\/edit\/([a-z0-9-]{1,40})(?:\/(review|preview|publish|discard|restore))?$/;
const METHODS = { "": ["GET", "POST"], review: ["GET"], preview: ["GET"], publish: ["POST"], discard: ["POST"], restore: ["POST"] };

const FORM_ERROR = "送出的內容太長或格式不對，請再試一次。";
const BUSY = "現在太忙了，請稍後再試一次。";
const MOVED = "這一頁打開之後，內容又被改過了（可能是在別的分頁）。下面是最新的內容，請在這裡重新改一次。";

export const RESTORE_ERRORS = {
  form: [400, "送出的格式不對，請從這一頁再按一次「回到上一版」。"],
  none: [409, "現在沒有可以回去的上一版。"],
  draft: [409, "你有一份還沒發布的修改。請先發布或放棄那份修改，再回到上一版。"],
  moved: [409, "網站在你打開這一頁之後變過了，所以這次沒有動。請看一下現在的網站，需要的話再按一次。"],
  busy: [503, BUSY],
};

const number = (value) => (/^\d{1,16}$/.test(value ?? "") ? Number(value) : null);

// showDone(extra)：用 index.js 的完成頁把錯誤顯示出來（回到上一版失敗時）。
export async function handleEdit(request, env, { slug, action = "", method, url, base, showDone }) {
  if (!METHODS[action].includes(method)) return pages.notFound();
  const secret = readCookie(request, `__Host-claim-${slug}`);
  if (!(await ownsSite(env, slug, secret))) return deniedPage();
  const state = await readState(env, slug);
  if (!state) return pages.notFound();
  const { live, draft } = state;
  const done = (did = "") => redirect(`/done/${slug}${did ? `?did=${did}` : ""}`);
  const review = (extra = {}, status = 200) =>
    reviewPage({ slug, groups: describeChanges(live.content, draft.content), at: draft.at, stale: draft.stale, cleaned: url.searchParams.get("note") === "cleaned", ...extra }, status);

  if (action === "") {
    // 過期的草稿不能接著改（存了也發布不了），帶去說明的那一頁。
    if (draft?.stale) return redirect(`/edit/${slug}/review`);
    const source = draft?.content ?? live.content;
    const view = { slug, source, basis: basisOf(state), draft: Boolean(draft), fields: toFields(source), errors: {} };
    if (method === "GET") return editPage(view);

    const form = await readForm(request, EDIT_BODY_MAX);
    if (!form) return editPage({ ...view, error: FORM_ERROR }, 400);
    if (form.get("basis") !== view.basis) return editPage({ ...view, error: MOVED }, 409);
    const { fields, errors, cleaned, content } = parseFields(form, source);
    if (Object.keys(errors).length) return editPage({ ...view, fields, errors }, 400);
    const result = await saveDraft(env, slug, content, { secret, basis: view.basis });
    if (result.same) return done("same");
    if (result.content) return redirect(`/edit/${slug}/review${cleaned ? "?note=cleaned" : ""}`);
    if (result.error === "stale") return redirect(`/edit/${slug}/review`);
    if (result.error === "required") return editPage({ ...view, fields, errors: { name: "名稱和主標題一定要寫。" } }, 400);
    return editPage({ ...view, fields, error: result.error === "moved" ? MOVED : BUSY }, result.error === "moved" ? 409 : 503);
  }

  if (action === "restore") {
    const form = await readForm(request);
    const [was, to] = [number(form?.get("live")), number(form?.get("prev"))];
    const result = !form || was === null || to === null ? { error: "form" } : await restorePrevious(env, slug, { live: was, prev: to });
    if (!result.error) return done("restored");
    const [status, error] = RESTORE_ERRORS[result.error] ?? RESTORE_ERRORS.busy;
    return showDone({ status, error });
  }

  // 下面的都要有草稿；沒有就回完成頁（已經發布或放棄了）。
  if (action === "discard") {
    if (!(await readForm(request))) return draft ? review({ error: FORM_ERROR }, 400) : done();
    await discardDraft(env, slug);
    return done(draft ? "discarded" : "");
  }
  if (!draft) return done();
  if (action === "review") return review();
  if (action === "preview") {
    const token = await previewToken(slug, secret, draft.salt);
    if ((await hash(token)) !== draft.tokenHash) return pages.notFound();
    return redirect(`${url.protocol}//${slug}.${base}/_z/preview/${token}`);
  }

  // publish
  const form = await readForm(request);
  const at = number(form?.get("at"));
  if (!form || at === null) return review({ error: FORM_ERROR }, 400);
  const result = await publishDraft(env, slug, { at });
  if (!result.error) return done("published");
  if (result.error === "none") return done();
  // 發布不成功時重新讀一次，畫出最新的那一份。
  const latest = await readState(env, slug);
  if (!latest?.draft) return done();
  const page = (extra, status) =>
    reviewPage({ slug, groups: describeChanges(latest.live.content, latest.draft.content), at: latest.draft.at, stale: latest.draft.stale, ...extra }, status);
  if (result.error === "stale" || latest.draft.stale) return page({}, 409);
  if (result.error === "moved") return page({ error: "這份修改在別的地方又存過一次，所以剛剛沒有發布。下面是最新的內容，確認之後再按一次「發布」。" }, 409);
  return page({ error: BUSY }, 503);
}

// 客戶網域上的預覽：/_z/preview/<鑰匙> 與 /_z/preview/<鑰匙>/photo/<代號>。
// 鑰匙雜湊後要和草稿存的一樣；沒有草稿（已經發布或放棄）、鑰匙不對，一律回傳 null（呼叫的人回 404）。
export async function showPreview(env, slug, token, photo, home) {
  const state = await readState(env, slug);
  if (!state?.draft || (await hash(token)) !== state.draft.tokenHash) return null;
  if (photo) return servePreviewPhoto(env, slug, photo, state.draft.content);
  return pages.previewPage(state.draft.content, home, { slug, token });
}
