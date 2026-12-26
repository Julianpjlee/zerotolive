import { TEMPLATES } from "./content.js";
import { escape, page } from "./html.js";
import { CONTACT_MAX, PROMPT_MAX } from "./limits.js";
import { siteBody } from "./site-html.js";

export function createPage({ prompt = "", contact = "", error = "" } = {}, status = 200) {
  return page({
    status,
    title: "免費做一個網站｜ZeroToLive",
    body: `<main>
<h1>說一兩句話，網站就上線</h1>
<p class="muted">不用註冊。按下「生成」，就會拿到一個完整的網站和網址。</p>
${error ? `<p class="error" role="alert">${escape(error)}</p>` : ""}
<form method="post" action="/">
<label for="prompt">你要做什麼網站？</label>
<textarea id="prompt" name="prompt" required maxlength="${PROMPT_MAX}" placeholder="例如：小巷咖啡，在台南巷子裡賣手沖咖啡和自己烤的司康、肉桂捲，週一公休。">${escape(prompt)}</textarea>
<p class="muted small hint">寫出名字、在做什麼、想讓客人知道的事。有電話、地址、營業時間也可以一起寫。</p>
<label for="contact">客人怎麼聯絡你？<span class="muted small">（可以先不填）</span></label>
<input id="contact" name="contact" maxlength="${CONTACT_MAX}" value="${escape(contact)}" placeholder="例如：0912-345-678，或 IG：@alleycoffee">
<button type="submit">生成</button>
</form>
</main>`,
  });
}

export function donePage({ content, url, simulated }) {
  return page({
    title: "網站上線了｜ZeroToLive",
    body: `<main>
<h1>網站上線了</h1>
<p class="muted">「${escape(content.name)}」的網站做好了（${TEMPLATES[content.template].label}版型）。網址在下面，現在就能打開，也可以直接傳給別人。</p>
<a class="address" href="${escape(url)}">${escape(url)}</a>
<a class="button" href="${escape(url)}">打開我的網站</a>
${
  content.missing.length
    ? `<div class="todo">
<h2>補上這些，網站會更完整</h2>
<p class="muted small">這些資料你還沒告訴我們，我們不會自己編，所以網站上先不放。</p>
<ul>${content.missing.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>
</div>`
    : ""
}
${simulated ? `<p class="error small">試用版說明：目前的文案是事先寫好的範例，不是 AI 依照你的話寫的。正式版才會接上 AI。</p>` : ""}
</main>`,
  });
}

export function sitePage(content, home) {
  return page({
    site: true,
    title: escape(content.tagline ? `${content.name}｜${content.tagline}` : content.name),
    description: escape(content.hero.lead),
    body: siteBody(content, home),
  });
}

export function notFound() {
  return page({
    status: 404,
    title: "找不到這個網站",
    body: `<main><h1>找不到這個網站</h1><p class="muted">網址可能打錯了。</p></main>`,
  });
}
