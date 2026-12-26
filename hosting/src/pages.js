import { escape, page } from "./html.js";
import { ABOUT_MAX, NAME_MAX } from "./limits.js";

const fields = ({ name = "", about = "" }) => `<label for="name">網站名稱</label>
<input id="name" name="name" required maxlength="${NAME_MAX}" value="${escape(name)}" placeholder="例如：小巷咖啡">
<label for="about">簡介</label>
<textarea id="about" name="about" required maxlength="${ABOUT_MAX}" placeholder="介紹一下你的店、你自己，或這個活動。">${escape(about)}</textarea>`;

const alert = (error) => (error ? `<p class="error" role="alert">${escape(error)}</p>` : "");

// 客戶網站的版面固定在這裡，客戶只能改裡面的文字。
const siteBody = ({ name, about }) => `<div class="site">
<header><div><h1>${escape(name)}</h1></div></header>
<main><p class="about">${escape(about)}</p></main>
</div>`;

export function createPage({ name, about, error } = {}, status = 200) {
  return page({
    status,
    title: "免費做一個網站｜ZeroToLive",
    body: `<main>
<h1>填兩格，網站就上線</h1>
<p class="muted">不用註冊，按下「生成」就會拿到網址。</p>
${alert(error)}
<form method="post" action="/">
${fields({ name, about })}
<button type="submit">生成</button>
</form>
<p class="small muted center"><a href="/mine">修改我之前做的網站</a></p>
</main>`,
  });
}

export function donePage({ name, slug, url }) {
  return page({
    title: "網站上線了｜ZeroToLive",
    body: `<main>
<h1>網站上線了</h1>
<p class="muted">「${escape(name)}」的網址在下面，現在就能打開，也可以直接傳給別人。</p>
<a class="address" href="${escape(url)}">${escape(url)}</a>
<a class="button" href="${escape(url)}">打開我的網站</a>
<a class="button secondary" href="/edit/${slug}">修改內容</a>
</main>`,
  });
}

export function sitePage(site, home) {
  return page({
    title: escape(site.name),
    body: `${siteBody(site)}
<footer><p class="muted small">用 <a href="${escape(home)}">ZeroToLive</a> 免費建立</p></footer>`,
  });
}

export function notFound() {
  return page({
    status: 404,
    title: "找不到這個網站",
    body: `<main><h1>找不到這個網站</h1><p class="muted">網址可能打錯了。</p></main>`,
  });
}

export function deniedPage() {
  return page({
    status: 403,
    title: "不能修改這個網站",
    body: `<main>
<h1>不能修改這個網站</h1>
<p class="muted">只有建立這個網站的人可以修改。</p>
<p class="muted">如果這是你做的：請用當初建立網站的那台手機或電腦、同一個瀏覽器再打開這一頁；已經登入修改過的話，請改用當時的帳號登入。</p>
<a class="button secondary" href="/mine">看我的網站</a>
</main>`,
  });
}

export function mockLoginPage({ next, error } = {}, status = 200) {
  return page({
    status,
    title: "登入｜ZeroToLive",
    body: `<main>
<h1>登入後就能修改</h1>
<p class="error">這是本機測試用的模擬登入，正式版會換成「使用 Google 登入」。</p>
${alert(error)}
<form method="post" action="/login">
<input type="hidden" name="next" value="${escape(next)}">
<label for="email">信箱</label>
<input id="email" name="email" type="email" required maxlength="200" placeholder="you@example.com">
<button type="submit">登入</button>
</form>
</main>`,
  });
}

export function loginUnavailablePage() {
  return page({
    status: 503,
    title: "登入還沒開放",
    body: `<main><h1>登入還沒開放</h1><p class="muted">修改功能準備好之後就能使用，你的網站不受影響。</p></main>`,
  });
}

export function minePage({ user, sites, siteUrl }) {
  const list = sites.length
    ? `<ul class="list">${sites
        .map(
          (site) =>
            `<li><span><strong>${escape(site.name)}</strong><br><a class="small muted" href="${escape(siteUrl(site.slug))}">${escape(siteUrl(site.slug))}</a></span><a class="chip" href="/edit/${site.slug}">修改</a></li>`,
        )
        .join("")}</ul>`
    : `<p class="muted">這個帳號還沒有網站。剛做好的網站，請在建立它的那個瀏覽器按「修改內容」，就會出現在這裡。</p>`;
  return page({
    title: "我的網站｜ZeroToLive",
    body: `<main>
<h1>我的網站</h1>
${list}
<a class="button secondary" href="/">再做一個</a>
<form method="post" action="/logout"><button class="link" type="submit">登出 ${escape(user.email)}</button></form>
</main>`,
  });
}

const NOTICES = { published: "已發布，網站已經更新。", restored: "已經回到上一版。" };

export function editPage({ site, url, error, notice, values }, status = 200) {
  const current = values ?? { name: site.draft_name ?? site.name, about: site.draft_about ?? site.about };
  return page({
    status,
    title: "修改網站｜ZeroToLive",
    body: `<main>
<h1>修改網站</h1>
<p class="muted small">網址：<a href="${escape(url)}">${escape(url)}</a></p>
${NOTICES[notice] ? `<p class="notice" role="status">${NOTICES[notice]}</p>` : ""}
${alert(error)}
<form method="post" action="/edit/${site.slug}/preview">
${fields(current)}
<button type="submit">預覽</button>
</form>
<p class="muted small center">按「預覽」不會改到正式網站，確認後再發布。</p>
${
  site.older > 0
    ? `<form method="post" action="/edit/${site.slug}/restore" class="divider">
<p class="muted small">改錯了？可以把網站換回上一次發布的內容。</p>
<button class="secondary" type="submit">回到上一版</button>
</form>`
    : ""
}
<p class="small muted center"><a href="/mine">我的網站</a></p>
</main>`,
  });
}

export function previewPage({ slug, draft }) {
  return page({
    title: "預覽｜ZeroToLive",
    body: `<div class="bar">
<p><strong>這是預覽，還沒發布。</strong>正式網站目前沒有改變。</p>
<div class="actions">
<a class="chip" href="/edit/${slug}">繼續修改</a>
<form method="post" action="/edit/${slug}/publish"><button class="chip primary" type="submit">發布</button></form>
</div>
</div>
${siteBody(draft)}`,
  });
}
