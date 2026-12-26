import { LIMITS, TEMPLATES } from "./content.js";
import { ICON_NAMES, PALETTES, WORDS } from "./edit.js";
import { escape, page } from "./html.js";
import { ICONS } from "./icons.js";
import { THEME } from "./site-css.js";

// 修改網站的頁面（後台的網域，只有建立者看得到）：表單、「這次改了什麼」。都沒有腳本。
// 客戶的字只會出現在輸入框的值與清單的文字裡，一律經過 escape()。

const L = LIMITS;
const range = (count) => Array.from({ length: count }, (_, index) => index);

// 台灣時間的「2026 年 12 月 26 日 14:03」。
export function when(ms) {
  const date = new Date(ms + 8 * 3600 * 1000);
  const two = (value) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()} 年 ${date.getUTCMonth() + 1} 月 ${date.getUTCDate()} 日 ${two(date.getUTCHours())}:${two(date.getUTCMinutes())}`;
}

export const STYLE_EDIT = `
input[type=checkbox],input[type=radio]{width:auto;margin:0 .5rem 0 0;accent-color:#047857;transform:scale(1.25)}
h2{font-size:1.25rem;margin:2rem 0 .5rem}
.back{margin:0 0 1rem}
.back a{color:#047857}
.edit label{margin:1rem 0 .375rem}
.edit .limit{font-weight:400;color:#71717a;font-size:.8125rem;margin-left:.375rem}
.edit textarea{min-height:6rem}
.edit textarea.tall{min-height:12rem}
.edit .hint{margin:.375rem 0 0}
.edit .field-error{margin:.375rem 0 0;color:#b91c1c;font-size:.875rem;font-weight:600}
.edit .bad{border-color:#b91c1c;background:#fef2f2}
.edit details.group{margin-top:1rem;padding:0 1rem}
.edit details.group[open]{padding-bottom:1.25rem}
.edit details.group>summary{display:flex;flex-wrap:wrap;align-items:baseline;gap:.25rem .75rem;font-size:1.0625rem}
.edit details.group>summary .sub{font-weight:400;color:#71717a;font-size:.875rem}
.edit details.group>summary .flag{font-weight:600;color:#b91c1c;font-size:.875rem}
.edit details.group>summary{list-style:none}
.edit details.group>summary::-webkit-details-marker{display:none}
.edit details.group>summary::after{content:"打開";margin-left:auto;font-weight:400;font-size:.875rem;color:#047857}
.edit details.group[open]>summary::after{content:"收起來"}
.edit .trio input{padding:.625rem .5rem}
.edit fieldset{margin:1rem 0 0;padding:.25rem 1rem 1rem;border:1px solid #e4e4e7;border-radius:.75rem;background:#fafafa;min-width:0}
.edit legend{padding:0 .5rem;font-weight:700}
.edit details.add{margin-top:1rem;border-style:dashed}
.edit details.add summary{color:#047857}
.edit details.add fieldset{border:0;padding:0 0 1rem;margin:0;background:none}
.edit .trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem}
.edit .pair{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:.5rem}
.edit .pair label,.edit .split label{margin-top:.75rem}
.edit .split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
.edit .check{display:flex;align-items:center;font-weight:400;margin-top:1rem}
.edit .check.danger{color:#b91c1c}
.edit .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem;border:0;padding:0;background:none}
.edit .choices legend{padding:0;margin-bottom:.375rem}
.edit .choice{display:flex;align-items:center;gap:.5rem;margin:0;padding:.75rem;border:1px solid #d4d4d8;border-radius:.75rem;background:#fff;font-weight:600;cursor:pointer}
.edit .choice:has(input:checked){border-color:#047857;outline:2px solid #a7f3d0}
.edit .swatch{flex:none;width:1.75rem;height:1.75rem;border-radius:50%;border:1px solid rgba(0,0,0,.15)}
${Object.entries(THEME)
  .map(([name, { brand }]) => `.sw-${name}{background:${brand}}`)
  .join("\n")}
.edit .has-photo{margin:.75rem 0 0;font-size:.875rem;color:#52525b}
.savebar{position:sticky;bottom:0;margin:1.5rem -1.25rem 0;padding:.75rem 1.25rem;background:rgba(255,255,255,.96);border-top:1px solid #e4e4e7}
.savebar button{margin-top:0}
.savebar p{margin:.5rem 0 0;text-align:center}
.problems{margin-top:1.5rem;padding:.75rem 1rem;border-radius:.75rem;background:#fef2f2;color:#b91c1c}
.problems p{margin:0;font-weight:700}
.problems ul{margin:.5rem 0 0;padding-left:1.25rem}
.changes{margin:1rem 0 0;padding:0 1.25rem;border:1px solid #e4e4e7;border-radius:.75rem}
.changes h3{font-size:.875rem;color:#71717a;margin:1rem 0 .25rem}
.changes ul{margin:0 0 1rem;padding-left:1.25rem}
.changes li{margin:.375rem 0;overflow-wrap:anywhere}
.steps{margin-top:2rem}
.steps form{margin:0}
.todo .secondary{margin-top:.75rem}
.todo .button{margin-top:1rem}
`;

// 一個文字欄位。name 是我們自己寫死的欄位名稱；值與錯誤訊息經過 escape()。
function field(view, name, label, max, { hint = "", multiline = false, tall = false, placeholder = "" } = {}) {
  const { fields, errors } = view;
  const id = `f-${name.replaceAll(".", "-")}`;
  const error = errors[name];
  const classes = [error ? "bad" : "", tall ? "tall" : ""].filter(Boolean).join(" ");
  const attrs = `id="${id}" name="${name}" maxlength="${max}"${classes ? ` class="${classes}"` : ""}${error ? ' aria-invalid="true"' : ""}${placeholder ? ` placeholder="${escape(placeholder)}"` : ""}`;
  return `<label for="${id}">${label}<span class="limit">最多 ${max} 個字</span></label>
${multiline ? `<textarea ${attrs}>${escape(fields[name] ?? "")}</textarea>` : `<input ${attrs} value="${escape(fields[name] ?? "")}">`}
${error ? `<p class="field-error">${escape(error)}</p>` : ""}${hint ? `<p class="muted small hint">${hint}</p>` : ""}`;
}

// 幾個並排的小欄位（主標題三行、標籤三個）：一個標題，下面每格各自有看不見的名稱給讀螢幕的軟體用。
function several(view, names, label, max, columns, hint = "") {
  const { fields, errors } = view;
  const inputs = names
    .map(
      (name, index) =>
        `<input name="${name}" maxlength="${max}" aria-label="${label}第 ${index + 1} 格"${errors[name] ? ' class="bad" aria-invalid="true"' : ""} value="${escape(fields[name] ?? "")}">`,
    )
    .join("\n");
  const problems = names.filter((name) => errors[name]).map((name) => `<p class="field-error">${escape(errors[name])}</p>`).join("");
  return `<label for="f-${names[0].replaceAll(".", "-")}">${label}<span class="limit">每格最多 ${max} 個字</span></label>
<div${columns ? ' class="trio"' : ""}>
${inputs.replace("<input ", `<input id="f-${names[0].replaceAll(".", "-")}" `)}
</div>
${problems}${hint ? `<p class="muted small hint">${hint}</p>` : ""}`;
}

const orderSelect = (view, name, rows) => `<label for="f-${name.replaceAll(".", "-")}">排在第幾個</label>
<select id="f-${name.replaceAll(".", "-")}" name="${name}">${range(rows)
  .map((i) => `<option value="${i + 1}"${view.fields[name] === String(i + 1) ? " selected" : ""}>第 ${i + 1} 個</option>`)
  .join("")}</select>`;

const removeBox = (view, name, label) =>
  `<label class="check danger"><input type="checkbox" name="${name}" value="1"${view.fields[name] === "1" ? " checked" : ""}>${label}</label>`;

// 清單的一格。已經有內容的直接顯示；空的收在「＋ 加一項」裡，打開才看得到（有填字或有錯時自動打開）。
function slot(view, { filled, legend, add, names, body }) {
  const open = filled || names.some((name) => view.fields[name] || view.errors[name]);
  if (filled) return `<fieldset>\n<legend>${legend}</legend>\n${body}\n</fieldset>`;
  return `<details class="add"${open ? " open" : ""}>\n<summary>＋ ${add}</summary>\n<fieldset>\n${body}\n</fieldset>\n</details>`;
}

function group(view, { title, sub, open = false, names, body }) {
  const bad = Object.keys(view.errors).some((name) => names.some((prefix) => name === prefix || name.startsWith(`${prefix}.`)));
  return `<details class="group"${open || bad ? " open" : ""}>
<summary><span>${title}</span><span class="sub">${sub}</span>${bad ? '<span class="flag">有地方要改</span>' : ""}</summary>
${body}
</details>`;
}

// view：{ slug, source（表單照著畫的那份內容：草稿或公開的那一版）, fields, errors, basis, draft（有沒有還沒發布的修改）, error }
export function editPage(view, status = 200) {
  const { slug, source, fields, errors, basis } = view;
  const words = WORDS[source.template];
  const palettes = TEMPLATES[source.template].palettes;
  const problems = Object.values(errors);

  const basics = `${field(view, "name", "名稱", L.name, { hint: "店名、品牌名或你的名字。會出現在網站最上面。" })}
${field(view, "tagline", "一句話介紹", L.tagline, { hint: "會出現在瀏覽器的分頁標題，和把網址分享出去時的預覽上。" })}
<fieldset class="choices">
<legend>配色</legend>
${palettes
  .map(
    (name) =>
      `<label class="choice"><input type="radio" name="palette" value="${name}"${fields.palette === name ? " checked" : ""}><span class="swatch sw-${name}" aria-hidden="true"></span>${PALETTES[name]}</label>`,
  )
  .join("\n")}
</fieldset>
<p class="muted small hint">這是「${TEMPLATES[source.template].label}」版型，有這兩種配色可以選。版型不能換。</p>`;

  const hero = `${field(view, "hero.eyebrow", "主標題上面的小字", L.hero.eyebrow)}
${several(view, range(L.hero.lines).map((i) => `hero.headline.${i}`), "主標題", L.hero.line, false, "一格是一行，最多三行；至少要寫一行。空的那一行不會出現。")}
${field(view, "hero.lead", "主標題下面的介紹", L.hero.lead, { multiline: true })}`;

  const head = (block) => `${field(view, `${block}.eyebrow`, "標題上面的小字", L[block].eyebrow)}
${field(view, `${block}.title`, "標題", L[block].title)}
${field(view, `${block}.lead`, "標題下面的說明", L[block].lead, { multiline: true })}`;

  const features = `${head("features")}
${range(L.features.rows)
  .map((i) => {
    const filled = i < source.features.list.length;
    return slot(view, {
      filled,
      legend: `第 ${i + 1} 項`,
      add: "加一項",
      names: [`features.${i}.title`, `features.${i}.text`],
      body: `${field(view, `features.${i}.title`, "標題", L.features.rowTitle)}
${field(view, `features.${i}.text`, "說明", L.features.rowText, { multiline: true })}
${orderSelect(view, `features.${i}.order`, L.features.rows)}
${filled ? removeBox(view, `features.${i}.remove`, "拿掉這一項") : ""}`,
    });
  })
  .join("\n")}
<p class="muted small hint">一項都沒有的時候，「${words.features}」這一區不會出現在網站上。</p>`;

  const items = `${head("items")}
${range(L.items.rows)
  .map((i) => {
    const filled = i < source.items.list.length;
    const iconName = `items.${i}.icon`;
    return slot(view, {
      filled,
      legend: `第 ${i + 1} 項`,
      add: "加一項",
      names: [`items.${i}.name`, `items.${i}.note`, `items.${i}.text`, ...range(L.items.tags).map((t) => `items.${i}.tag.${t}`)],
      body: `${field(view, `items.${i}.name`, "名稱", L.items.name)}
${field(view, `items.${i}.note`, "補充（可以不寫）", L.items.note, { hint: "名稱下面的一行小字。" })}
${field(view, `items.${i}.text`, "說明（可以不寫）", L.items.text, { multiline: true })}
${several(view, range(L.items.tags).map((t) => `items.${i}.tag.${t}`), "標籤（可以不寫）", L.items.tag, true)}
<div class="split">
<div><label for="f-items-${i}-icon">小圖示</label>
<select id="f-items-${i}-icon" name="${iconName}"><option value="">不放</option>${ICONS.map((name) => `<option value="${name}"${fields[iconName] === name ? " selected" : ""}>${ICON_NAMES[name] ?? name}</option>`).join("")}</select></div>
<div>${orderSelect(view, `items.${i}.order`, L.items.rows)}</div>
</div>
${filled && source.items.list[i].photo ? '<p class="has-photo">這一項有照片。換順序時照片會跟著它；拿掉這一項，照片也會一起拿掉。</p>' : '<p class="muted small hint">小圖示只在這一項沒有照片的時候出現。</p>'}
${filled ? removeBox(view, `items.${i}.remove`, "拿掉這一項") : ""}`,
    });
  })
  .join("\n")}
<p class="muted small hint">最多 ${L.items.rows} 項。照片在完成頁放（先把這次的修改發布）。</p>`;

  const quoteNames = range(L.story.lines).map((i) => `story.quote.${i}`);
  const story = `${field(view, "story.eyebrow", "標題上面的小字", L.story.eyebrow)}
${field(view, "story.title", "標題", L.story.title)}
${
  // 個人作品版型的網站上不放金句，所以不給改；原本有的值原樣帶著。
  source.template === "portfolio"
    ? quoteNames.map((name) => `<input type="hidden" name="${name}" value="${escape(fields[name] ?? "")}">`).join("")
    : several(view, quoteNames, "金句", L.story.line, false, "放在內文旁邊的大字，一格是一行，可以不寫。")
}
${field(view, "story.text", "內文", L.story.text, { multiline: true, tall: true, hint: "空一行就是分段。沒有內文的時候，這一區不會出現在網站上。" })}`;

  const contact = `${field(view, "contact.title", "標題", L.contact.title)}
${field(view, "contact.text", "說明", L.contact.text, { multiline: true })}
<p class="muted small hint">下面每一列是一項資訊，例如「地址」「營業時間」。項目寫「聯絡方式」的那一列，內容如果是電話、Email、「IG：@帳號」或「LINE：帳號」，網站上會變成可以直接點的按鈕。</p>
${range(L.info.rows)
  .map((i) => {
    const filled = i < source.info.length;
    return slot(view, {
      filled,
      legend: `第 ${i + 1} 列`,
      add: "加一列",
      names: [`info.${i}.label`, `info.${i}.value`],
      body: `${field(view, `info.${i}.label`, "項目", L.info.label)}
${field(view, `info.${i}.value`, "內容", L.info.value)}
${orderSelect(view, `info.${i}.order`, L.info.rows)}
${filled ? removeBox(view, `info.${i}.remove`, "拿掉這一列") : ""}`,
    });
  })
  .join("\n")}
<p class="muted small hint">一列都沒有的時候，「${words.contact}」這一區不會出現在網站上。我們不會幫你編任何資料。</p>`;

  const missing = source.missing.length
    ? group(view, {
        title: "提醒清單",
        sub: `${source.missing.length} 項`,
        names: ["missing"],
        body: `<p class="muted small hint">這些是完成頁上「網站上還沒有這些」的提醒，只有你看得到。已經補上、或不需要的，可以勾起來。</p>
${source.missing.map((entry, i) => `<label class="check"><input type="checkbox" name="missing.${i}.drop" value="1"${fields[`missing.${i}.drop`] === "1" ? " checked" : ""}>不用再提醒我「${escape(entry)}」</label>`).join("\n")}`,
      })
    : "";

  return page({
    status,
    form: true,
    title: "修改網站內容｜ZeroToLive",
    body: `<main class="edit">
<p class="back small"><a href="/done/${slug}">← 回到完成頁</a></p>
<h1>修改網站內容</h1>
<p class="muted">點開要改的那一區，改好按最下面的「存起來」。存起來之後可以先看預覽；按「發布」之前，訪客看到的網站不會變。</p>
${view.draft ? `<p class="notice">這是你上次存起來、還沒發布的修改，可以接著改。</p>` : ""}
${view.error ? `<p class="error" role="alert">${escape(view.error)}</p>` : ""}
${
  problems.length
    ? `<div class="problems" role="alert"><p>有 ${problems.length} 個地方要改，改好再存一次：</p><ul>${problems.map((problem) => `<li>${escape(problem)}</li>`).join("")}</ul></div>`
    : ""
}
<form method="post" action="/edit/${slug}">
<input type="hidden" name="basis" value="${escape(basis)}">
${group(view, { title: "基本資料", sub: "名稱、一句話介紹、配色", open: true, names: ["name", "tagline", "palette"], body: basics })}
${group(view, { title: "第一個畫面", sub: "主標題與介紹", names: ["hero"], body: hero })}
${group(view, { title: words.features, sub: `${source.features.list.length} 項`, names: ["features"], body: features })}
${group(view, { title: words.items, sub: `${source.items.list.length} 項`, names: ["items"], body: items })}
${group(view, { title: words.story, sub: source.story.text ? "標題與內文" : "還沒有內文", names: ["story"], body: story })}
${group(view, { title: words.contact, sub: `${source.info.length} 列資訊`, names: ["contact", "info"], body: contact })}
${missing}
<div class="savebar">
<button type="submit">存起來，看看改了什麼</button>
<p class="muted small">存起來不會馬上公開。</p>
</div>
</form>
</main>`,
  });
}

// 「這次改了什麼」：草稿和公開的那一版的差別，加上看預覽、發布、繼續修改、放棄。
// view：{ slug, groups（describeChanges() 的結果）, at（草稿的時間）, stale, cleaned, error }
export function reviewPage(view, status = 200) {
  const { slug, groups, at, stale } = view;
  const list = groups.length
    ? `<div class="changes">${groups
        .map((entry) => `<h3>${escape(entry.title)}</h3><ul>${entry.lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>`)
        .join("")}</div>`
    : `<p class="muted">和現在的網站比起來，沒有不一樣的地方。</p>`;
  return page({
    status,
    form: true,
    title: "還沒發布的修改｜ZeroToLive",
    body: `<main class="edit">
<p class="back small"><a href="/done/${slug}">← 回到完成頁</a></p>
<h1>${stale ? "這份修改不能發布了" : "修改存好了，還沒發布"}</h1>
<p class="muted">訪客現在看到的還是原本的網站。${stale ? "" : "先看預覽，沒問題再按「發布」。"}（${when(at)} 存的）</p>
${view.error ? `<p class="error" role="alert">${escape(view.error)}</p>` : ""}
${view.cleaned ? `<p class="notice">你寫的字裡夾了看不見的字元，我們拿掉了。存下來的內容以這一頁和預覽為準。</p>` : ""}
${
  stale
    ? `<p class="error" role="alert">你存了這份修改之後，網站又變了（例如換了照片，或回到上一版）。為了不蓋掉那些變動，這份修改不能發布。請先把下面要改的地方記下來，按「放棄修改」，再重新改一次。</p>`
    : `<a class="button" href="/edit/${slug}/preview">看預覽</a>`
}
<h2>這次改了什麼</h2>
${list}
<div class="steps">
${
  stale
    ? ""
    : `<form method="post" action="/edit/${slug}/publish"><input type="hidden" name="at" value="${at}"><button type="submit">發布</button></form>
<p class="muted small center">發布之後，網站馬上換成新的內容。之後還可以在完成頁按「回到上一版」換回來。</p>
<a class="button secondary" href="/edit/${slug}">繼續修改</a>`
}
<form method="post" action="/edit/${slug}/discard"><button class="link" type="submit">放棄修改</button></form>
</div>
</main>`,
  });
}

// 不是建立者：不管有沒有這個網站，都是同一頁。
export function deniedPage() {
  return page({
    status: 403,
    form: true,
    title: "不能在這裡修改｜ZeroToLive",
    body: `<main>
<h1>不能在這裡修改</h1>
<p class="muted">只有建立網站的那個瀏覽器可以修改。如果這是你做的網站，請用當初建立它的那台手機或電腦、同一個瀏覽器再打開。</p>
</main>`,
  });
}
