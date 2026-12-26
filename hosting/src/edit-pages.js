import { LIMITS, TEMPLATES } from "./content.js";
import { CUSTOM, ICON_NAMES, INFO_LABELS, lookChoices, PALETTES, WORDS } from "./edit.js";
import { escape, page } from "./html.js";
import { ICONS } from "./icons.js";
import { AXES, optionsOf } from "./look.js";
import { PALETTES as PALETTE_DATA } from "./palettes.js";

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
.limit{font-weight:400;color:#71717a;font-size:.8125rem;margin-left:.375rem}
.back{margin:0 0 .5rem}
.back a,a.quiet{display:inline-flex;align-items:center;min-height:2.75rem;color:#047857}
a.quiet{display:flex;justify-content:center;margin-top:1rem;color:#71717a;font-size:.875rem}
.edit label{margin:1rem 0 .375rem}
.edit textarea{min-height:6rem}
.edit textarea.tall{min-height:12rem}
.edit .hint{margin:.375rem 0 0}
.edit .field-error{margin:.375rem 0 0;color:#b91c1c;font-size:.875rem;font-weight:600}
.edit .bad{border-color:#b91c1c;background:#fef2f2}
.edit details.group{margin-top:1rem;padding:0 1rem}
.edit details.group[open]{padding-bottom:1.25rem}
.edit details.group>summary{display:flex;flex-wrap:wrap;align-items:baseline;gap:.125rem .75rem;font-size:1.0625rem}
.edit details.group>summary .sub{flex-basis:100%;order:3;font-weight:400;color:#71717a;font-size:.875rem;overflow-wrap:anywhere}
.edit details.group>summary .flag{font-weight:600;color:#b91c1c;font-size:.875rem}
.edit details.group>summary{list-style:none}
.edit details.group>summary::-webkit-details-marker{display:none}
.edit details.group>summary::after{content:"打開";margin-left:auto;font-weight:400;font-size:.875rem;color:#047857}
.edit details.group[open]>summary::after{content:"收起來"}
.edit .absent{margin:0 0 .5rem;padding:.625rem .875rem;border-radius:.5rem;background:#fffbeb;color:#92400e;font-size:.875rem}
.edit .trio input{padding:.625rem .5rem}
.edit fieldset{margin:1rem 0 0;padding:.25rem 1rem 1rem;border:1px solid #e4e4e7;border-radius:.75rem;background:#fafafa;min-width:0}
.edit legend{padding:0 .5rem;font-weight:700;max-width:100%;overflow-wrap:anywhere}
.edit fieldset:has(>.check.danger input:checked){border-style:dashed;background:#fff}
.edit fieldset:has(>.check.danger input:checked)>:not(.check):not(legend){opacity:.35}
.edit fieldset:has(>.check.danger input:checked)>legend{text-decoration:line-through;color:#71717a}
.edit details.add{margin-top:1rem;border-style:dashed}
.edit details.add summary{color:#047857}
.edit details.add fieldset{border:0;padding:0 0 1rem;margin:0;background:none}
.edit .trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem}
.edit fieldset.lines{border:0;padding:0;background:none}
.edit fieldset.lines legend{padding:0;margin-bottom:.375rem;font-weight:600}
.edit .line{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:.625rem;margin-top:.5rem}
.edit .line label{margin:0;font-weight:400;font-size:.875rem;color:#52525b;white-space:nowrap}
.edit .split label{margin-top:.75rem}
.edit .split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}
.edit .check{display:flex;align-items:center;min-height:2.75rem;font-weight:400;margin:.5rem 0 0}
.edit .check.danger{color:#b91c1c}
@supports selector(:has(*)){
.edit .custom-label{display:none}
.edit .info-row:has(select.kind option[value=${CUSTOM}]:checked) .custom-label,.edit .info-row:has(.custom-label .bad) .custom-label{display:block}
}
.edit .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem;border:0;padding:0;background:none}
.edit .choices legend{padding:0;margin-bottom:.375rem}
.edit .choice{display:flex;align-items:center;gap:.5rem;margin:0;padding:.75rem;border:1px solid #d4d4d8;border-radius:.75rem;background:#fff;font-weight:600;cursor:pointer}
.edit .choice:has(input:checked){border-color:#047857;outline:2px solid #a7f3d0}
.edit .swatch{flex:none;width:1.75rem;height:1.75rem;border-radius:50%;border:1px solid rgba(0,0,0,.15)}
${Object.entries(PALETTE_DATA)
  .map(([name, { surfaces }]) => `.sw-${name}{background:linear-gradient(135deg,${surfaces.bg.bg} 0 50%,${surfaces.bg.btn === surfaces.bg.ink ? surfaces.accent.bg : surfaces.bg.btn} 50% 100%)}`)
  .join("\n")}
.edit .looks{grid-template-columns:minmax(0,1fr)}
.edit .look{align-items:flex-start;min-height:2.75rem}
.edit .look input{margin-top:.4rem}
.edit .look>span:last-child{display:grid;gap:.125rem}
.edit .look small{font-weight:400;font-size:.875rem;color:#52525b;line-height:1.5}
.edit .look .now{display:inline-block;margin-left:.5rem;padding:0 .5rem;border-radius:999px;background:#ecfdf5;color:#047857;font-size:.75rem;font-weight:700;vertical-align:middle}
.edit .pal legend small{font-weight:400;color:#71717a}
@supports selector(:has(*)){
.edit .pal{display:none}
${["now", ..."abcdef"].map((slot) => `.edit:has(input[name=look][data-slot=${slot}]:checked) .pal-${slot}`).join(",")}{display:grid}
.edit .pal legend small{display:none}
}
.edit .has-photo{margin:.75rem 0 0;font-size:.875rem;color:#52525b}
.edit [id]{scroll-margin:1rem 0 6rem}
.savebar{position:sticky;bottom:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.25rem .75rem;margin:1.5rem -1.25rem 0;padding:.5rem 1.25rem;background:rgba(255,255,255,.96);border-top:1px solid #e4e4e7}
.savebar button{margin-top:0;padding:.625rem 1rem;font-size:1.0625rem}
.savebar p{margin:0;font-size:.8125rem;line-height:1.4}
.problems{margin-top:1.5rem;padding:.75rem 1rem;border-radius:.75rem;background:#fef2f2;color:#b91c1c}
.problems p{margin:0;font-weight:700}
.problems ul{margin:.5rem 0 0;padding-left:1.25rem}
.problems a{display:inline-block;padding:.375rem 0;color:inherit}
.changes{margin:1rem 0 0;padding:0 1.25rem;border:1px solid #e4e4e7;border-radius:.75rem}
.changes h3{font-size:.875rem;color:#71717a;margin:1rem 0 .25rem}
.changes ul{margin:0 0 1rem;padding-left:1.25rem}
.changes li{margin:.375rem 0;overflow-wrap:anywhere}
.steps{margin-top:2rem}
.steps form{margin:0}
.todo .secondary{margin-top:.75rem}
.todo .button{margin-top:1rem}
`;

const idOf = (name) => `f-${name.replaceAll(".", "-")}`;

// 一個文字欄位。name 是我們自己寫死的欄位名稱；值與錯誤訊息經過 escape()。
// 每一格都把上限寫在標題旁邊：沒有腳本，打到上限時瀏覽器不會說為什麼打不進去。
function field(view, name, label, max, { hint = "", multiline = false, tall = false, placeholder = "" } = {}) {
  const { fields, errors } = view;
  const id = idOf(name);
  const error = errors[name];
  const classes = [error ? "bad" : "", tall ? "tall" : ""].filter(Boolean).join(" ");
  const attrs = `id="${id}" name="${name}" maxlength="${max}"${classes ? ` class="${classes}"` : ""}${error ? ' aria-invalid="true"' : ""}${placeholder ? ` placeholder="${escape(placeholder)}"` : ""}`;
  return `<label for="${id}">${label}<span class="limit">最多 ${max} 個字</span></label>
${multiline ? `<textarea ${attrs}>${escape(fields[name] ?? "")}</textarea>` : `<input ${attrs} value="${escape(fields[name] ?? "")}">`}
${error ? `<p class="field-error">${escape(error)}</p>` : ""}${hint ? `<p class="muted small hint">${hint}</p>` : ""}`;
}

// 幾個一組的小欄位，每一格都有自己的 id（錯誤清單的連結要跳得到）。
// - 直的（主標題、金句，一格是一行）：每一格前面寫「第 N 行」，格子之間留一點空。
// - 橫的（標籤三個）：並排，各自有看不見的名稱給讀螢幕的軟體用。
function several(view, names, label, max, columns, { hint = "", placeholders = [] } = {}) {
  const { fields, errors } = view;
  const input = (name, index, extra = "") =>
    `<input id="${idOf(name)}" name="${name}" maxlength="${max}"${extra}${errors[name] ? ' class="bad" aria-invalid="true"' : ""}${placeholders[index] ? ` placeholder="${escape(placeholders[index])}"` : ""} value="${escape(fields[name] ?? "")}">`;
  const problems = names.filter((name) => errors[name]).map((name) => `<p class="field-error">${escape(errors[name])}</p>`).join("");
  const tail = `${problems}${hint ? `<p class="muted small hint">${hint}</p>` : ""}`;
  if (columns) {
    return `<label for="${idOf(names[0])}">${label}<span class="limit">每格最多 ${max} 個字</span></label>
<div class="trio">
${names.map((name, index) => input(name, index, index ? ` aria-label="${label}第 ${index + 1} 格"` : "")).join("\n")}
</div>
${tail}`;
  }
  return `<fieldset class="lines">
<legend>${label}<span class="limit">每行最多 ${max} 個字</span></legend>
${names.map((name, index) => `<div class="line"><label for="${idOf(name)}">第 ${index + 1} 行</label>${input(name, index)}</div>`).join("\n")}
</fieldset>
${tail}`;
}

// 「排在第幾個」。只給用得到的位置：已經有的項目是 1 到現在的項數，新加的多一個「最後面」。
// 送回來的值如果比這個大（出錯退回時），也列出來，選的那一個才不會跑掉。
const orderSelect = (view, name, limit) => {
  const picked = Number(view.fields[name]) || 0;
  return `<label for="${idOf(name)}">排在第幾個</label>
<select id="${idOf(name)}" name="${name}">${range(Math.max(limit, picked))
    .map((i) => `<option value="${i + 1}"${picked === i + 1 ? " selected" : ""}>第 ${i + 1} 個</option>`)
    .join("")}</select>
<p class="muted small hint">只要改想搬的那一項，其他的會自動往後排。</p>`;
};

const removeBox = (view, name, label) =>
  `<label class="check danger"><input type="checkbox" name="${name}" value="1"${view.fields[name] === "1" ? " checked" : ""}>${label}</label>`;

// 清單的一格。已經有內容的直接顯示，框的標題帶著它現在的名稱（「第 2 項：司康」）；
// 空的收在「＋ 加一項」裡，打開才看得到（有填字或有錯時自動打開）。勾了「拿掉」的那一格用 CSS 變淡。
function slot(view, { filled, legend, current = "", add, names, body }) {
  const open = filled || names.some((name) => view.fields[name] || view.errors[name]);
  if (filled) return `<fieldset>\n<legend>${legend}${current ? `：${escape(current)}` : ""}</legend>\n${body}\n</fieldset>`;
  return `<details class="add"${open ? " open" : ""}>\n<summary>＋ ${add}</summary>\n<fieldset>\n${body}\n</fieldset>\n</details>`;
}

// 一區。sub：收起來時標題下面那一行（網站上這一區的標題，或「現在不會出現在網站上」）。
// absent：這一區現在不會出現在網站上的原因與該補什麼，放在打開後的最上面。
function group(view, { title, sub, open = false, names, absent = "", body }) {
  const bad = Object.keys(view.errors).some((name) => names.some((prefix) => name === prefix || name.startsWith(`${prefix}.`)));
  return `<details class="group"${open || bad ? " open" : ""}>
<summary><span>${title}</span><span class="sub">${sub}</span>${bad ? '<span class="flag">有地方要改</span>' : ""}</summary>
${absent ? `<p class="absent">${absent}</p>` : ""}${body}
</details>`;
}

// 這一區在網站上的標題（客戶的字，經過 escape()）；沒寫標題時不說。
const onSite = (title) => (title ? `網站上的標題：${escape(title)}` : "網站上沒有另外寫標題");
const ABSENT = "現在不會出現在網站上";

// view：{ slug, source（表單照著畫的那份內容：草稿或公開的那一版）, fields, errors, basis, draft（有沒有還沒發布的修改）, error, kept }
// kept：表單是舊的、但客戶打的字留著重新畫（"same"／"differ"／"reset"，見 edit.js 的 carryOver()）。
export function editPage(view, status = 200) {
  const { slug, source, fields, errors, basis } = view;
  const words = WORDS[source.template];
  const choices = lookChoices(source);
  // 品項的小圖示只有「表格清單」那種排法會畫出來；這個版型用不到的話，表單不問，原本的值用隱藏欄位照樣帶著。
  const iconStyles = optionsOf(source.template, "items").includes("sheet") ? AXES.items.sheet.label : "";
  const usesIcons = iconStyles !== "";
  const problems = Object.entries(errors);
  const counts = { features: source.features.list.length, items: source.items.list.length, info: source.info.length };

  const basics = `${field(view, "name", "名稱", L.name, { hint: "店名、品牌名或你的名字。會出現在網站最上面。" })}
${field(view, "tagline", "一句話介紹", L.tagline, { placeholder: "例如：巷子裡的手沖咖啡與現烤司康", hint: "會出現在瀏覽器的分頁標題，和把網址分享出去時的預覽上。" })}
<fieldset class="choices looks" id="f-look">
<legend>換一個樣子</legend>
${choices
  .map(
    (choice) =>
      `<label class="choice look"><input type="radio" name="look" value="${choice.key}" data-slot="${choice.slot}"${fields.look === choice.key ? " checked" : ""}><span class="swatch sw-${choice.palette}" aria-hidden="true"></span><span><strong>${choice.title}${choice.now ? '<span class="now">現在的樣子</span>' : ""}</strong><small>${choice.sub}</small></span></label>`,
  )
  .join("\n")}
</fieldset>
<p class="muted small hint">樣子決定整個網站長什麼樣：第一個畫面怎麼排、字體、照片怎麼放。每一個都是搭配好的，換了之後內容都還在；存起來以後可以先看預覽，不喜歡再換回來。</p>
${choices
  .map(
    (choice) => `<fieldset class="choices pal pal-${choice.slot}"${choice === choices[0] ? ' id="f-palette"' : ""}>
<legend>配色<small>（選「${choice.title}」時用這一組）</small></legend>
${choice.palettes
  .map(
    (name) =>
      `<label class="choice"><input type="radio" name="palette.${choice.slot}" value="${name}"${fields[`palette.${choice.slot}`] === name ? " checked" : ""}><span class="swatch sw-${name}" aria-hidden="true"></span>${PALETTES[name]}</label>`,
  )
  .join("\n")}
</fieldset>`,
  )
  .join("\n")}
<p class="muted small hint">每個樣子有自己搭得起來的幾種配色，先選好的是我們替它配的那一種。這是「${TEMPLATES[source.template].label}」版型，版型不能換。</p>`;

  const hero = `${field(view, "hero.eyebrow", "主標題上面的小字", L.hero.eyebrow, { placeholder: "例如：台南・巷子裡的咖啡店", hint: "可以不寫。" })}
${several(view, range(L.hero.lines).map((i) => `hero.headline.${i}`), "主標題", L.hero.line, false, { hint: "網站上最大的那幾個字。最多三行；至少要寫一行，空的那一行不會出現。" })}
${field(view, "hero.lead", "主標題下面的介紹", L.hero.lead, { multiline: true, placeholder: "例如：用一兩句話說你在做什麼。" })}`;

  const head = (block, examples) => `${field(view, `${block}.eyebrow`, "標題上面的小字", L[block].eyebrow, { placeholder: `例如：${examples[0]}`, hint: "可以不寫。" })}
${field(view, `${block}.title`, "標題", L[block].title, { placeholder: `例如：${examples[1]}` })}
${field(view, `${block}.lead`, "標題下面的說明", L[block].lead, { multiline: true, placeholder: "可以不寫。" })}`;

  const features = `${head("features", ["我們的堅持", "這是一間怎樣的店"])}
${range(L.features.rows)
  .map((i) => {
    const filled = i < counts.features;
    return slot(view, {
      filled,
      legend: `第 ${i + 1} 項`,
      current: fields[`features.${i}.title`],
      add: "加一項",
      names: [`features.${i}.title`, `features.${i}.text`],
      body: `${field(view, `features.${i}.title`, "標題", L.features.rowTitle, { placeholder: "例如：每天現烤" })}
${field(view, `features.${i}.text`, "說明", L.features.rowText, { multiline: true })}
${orderSelect(view, `features.${i}.order`, counts.features + (filled ? 0 : 1))}
${filled ? removeBox(view, `features.${i}.remove`, "拿掉這一項") : ""}`,
    });
  })
  .join("\n")}
<p class="muted small hint">最多 ${L.features.rows} 項。一項都沒有的時候，這一區不會出現在網站上。</p>`;

  const items = `${head("items", ["今天有什麼", "我們賣的東西"])}
${range(L.items.rows)
  .map((i) => {
    const filled = i < counts.items;
    const iconName = `items.${i}.icon`;
    return slot(view, {
      filled,
      legend: `第 ${i + 1} 項`,
      current: fields[`items.${i}.name`],
      add: "加一項",
      names: [`items.${i}.name`, `items.${i}.note`, `items.${i}.text`, ...range(L.items.tags).map((t) => `items.${i}.tag.${t}`)],
      body: `${field(view, `items.${i}.name`, "名稱", L.items.name)}
${field(view, `items.${i}.note`, "補充（可以不寫）", L.items.note, { placeholder: "例如：只有週末才有", hint: "名稱下面的一行小字。" })}
${field(view, `items.${i}.text`, "說明（可以不寫）", L.items.text, { multiline: true })}
${several(view, range(L.items.tags).map((t) => `items.${i}.tag.${t}`), "標籤（可以不寫）", L.items.tag, true, { placeholders: ["例如：外帶"] })}
${
  usesIcons
    ? `<div class="split">
<div><label for="f-items-${i}-icon">小圖示</label>
<select id="f-items-${i}-icon" name="${iconName}"><option value="">不放</option>${ICONS.map((name) => `<option value="${name}"${fields[iconName] === name ? " selected" : ""}>${ICON_NAMES[name] ?? name}</option>`).join("")}</select></div>
<div>${orderSelect(view, `items.${i}.order`, counts.items + (filled ? 0 : 1))}</div>
</div>`
    : `<input type="hidden" name="${iconName}" value="${escape(fields[iconName] ?? "")}">
${orderSelect(view, `items.${i}.order`, counts.items + (filled ? 0 : 1))}`
}
${filled && source.items.list[i].photo ? '<p class="has-photo">這一項有照片。換順序時照片會跟著它；拿掉這一項，照片也會一起拿掉。</p>' : usesIcons ? `<p class="muted small hint">小圖示只有「${iconStyles}」那種排法會用到。</p>` : ""}
${filled ? removeBox(view, `items.${i}.remove`, "拿掉這一項") : ""}`,
    });
  })
  .join("\n")}
<p class="muted small hint">最多 ${L.items.rows} 項。照片在完成頁放（先把這次的修改發布）。</p>`;

  const quoteNames = range(L.story.lines).map((i) => `story.quote.${i}`);
  const story = `${field(view, "story.eyebrow", "標題上面的小字", L.story.eyebrow, { placeholder: "例如：關於這間店", hint: "可以不寫。" })}
${field(view, "story.title", "標題", L.story.title, { placeholder: "例如：從一台烤箱開始" })}
${
  // 個人作品版型的網站上不放金句，所以不給改；原本有的值原樣帶著。
  source.template === "portfolio"
    ? quoteNames.map((name) => `<input type="hidden" name="${name}" value="${escape(fields[name] ?? "")}">`).join("")
    : several(view, quoteNames, "金句", L.story.line, false, { hint: "放在內文旁邊的大字，可以不寫。" })
}
${field(view, "story.text", "內文", L.story.text, { multiline: true, tall: true, hint: "空一行就是分段。沒有內文的時候，這一區不會出現在網站上。" })}`;

  const contact = `${field(view, "contact.title", "標題", L.contact.title, { placeholder: "例如：怎麼找到我們" })}
${field(view, "contact.text", "說明", L.contact.text, { multiline: true, placeholder: "可以不寫。" })}
<p class="muted small hint">下面每一列是一項資訊。項目選「電話」「LINE」「IG」「Email」的那一列，內容只要寫號碼或帳號，網站上就會變成可以直接點的按鈕。</p>
${range(L.info.rows)
  .map((i) => {
    const filled = i < counts.info;
    const kind = `info.${i}.label`;
    const custom = `info.${i}.custom`;
    return slot(view, {
      filled,
      legend: `第 ${i + 1} 列`,
      current: fields[kind] === CUSTOM ? fields[custom] : fields[kind],
      add: "加一列",
      names: [kind, `info.${i}.value`],
      body: `<div class="info-row">
<label for="${idOf(kind)}">項目</label>
<select class="kind${errors[kind] ? " bad" : ""}" id="${idOf(kind)}" name="${kind}"${errors[kind] ? ' aria-invalid="true"' : ""}><option value="">請選擇</option>${INFO_LABELS.map((label) => `<option value="${label}"${fields[kind] === label ? " selected" : ""}>${label}</option>`).join("")}<option value="${CUSTOM}"${fields[kind] === CUSTOM ? " selected" : ""}>自己寫</option></select>
${errors[kind] ? `<p class="field-error">${escape(errors[kind])}</p>` : ""}<div class="custom-label">
${field(view, custom, "自己寫的項目", L.info.label, { placeholder: "例如：停車", hint: "項目選「自己寫」的時候才會用到這一格。" })}
</div>
${field(view, `info.${i}.value`, "內容", L.info.value, { placeholder: "例如：0912-345-678" })}
</div>
${orderSelect(view, `info.${i}.order`, counts.info + (filled ? 0 : 1))}
${filled ? removeBox(view, `info.${i}.remove`, "拿掉這一列") : ""}`,
    });
  })
  .join("\n")}
<p class="muted small hint">最多 ${L.info.rows} 列。一列都沒有的時候，這一區不會出現在網站上。我們不會幫你編任何資料。</p>`;

  const missing = source.missing.length
    ? group(view, {
        title: "提醒清單",
        sub: `${source.missing.length} 項，只有你看得到`,
        names: ["missing"],
        body: `<p class="muted small hint">這些是完成頁上「網站上還沒有這些」的提醒，只有你看得到。已經補上、或不需要的，可以勾起來。</p>
${source.missing.map((entry, i) => `<label class="check"><input type="checkbox" name="missing.${i}.drop" value="1"${fields[`missing.${i}.drop`] === "1" ? " checked" : ""}>不用再提醒我「${escape(entry)}」</label>`).join("\n")}`,
      })
    : "";

  const kept = {
    same: "",
    differ: `<p class="error" role="alert">「${words.items}」那一區和最新的內容不一樣（可能在別的地方加過、拿掉過或換過順序）。存之前請特別看一下那一區。</p>`,
    reset: `<p class="error" role="alert">「${words.items}」那一區在別的地方改過，而且裡面有照片。為了不把照片配到別的項目上，那一區換成了最新的內容；你剛剛在那一區改的要重新改一次，其他地方打的字都還在。</p>`,
  }[view.kept ?? "same"];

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
${kept}
${
  problems.length
    ? `<div class="problems" role="alert"><p>有 ${problems.length} 個地方要改，改好再存一次：</p><ul>${problems.map(([name, problem]) => `<li><a href="#${idOf(name)}">${escape(problem)}</a></li>`).join("")}</ul></div>`
    : ""
}
<form method="post" action="/edit/${slug}">
<input type="hidden" name="basis" value="${escape(basis)}">
${group(view, { title: "基本資料", sub: "名稱、一句話介紹、樣子、配色", open: true, names: ["name", "tagline", "look", "palette"], body: basics })}
${group(view, { title: "第一個畫面", sub: `網站上的主標題：${escape(source.hero.headline.join(""))}`, names: ["hero"], body: hero })}
${group(view, {
  title: words.features,
  sub: counts.features ? onSite(source.features.title) : ABSENT,
  absent: counts.features ? "" : `「${words.features}」這一區${ABSENT}，因為一項都還沒有。在下面按「＋ 加一項」，寫好標題和說明就會出現。`,
  names: ["features"],
  body: features,
})}
${group(view, {
  title: words.items,
  sub: counts.items ? onSite(source.items.title) : ABSENT,
  absent: counts.items ? "" : `「${words.items}」這一區${ABSENT}，因為一項都還沒有。在下面按「＋ 加一項」，寫好名稱就會出現。`,
  names: ["items"],
  body: items,
})}
${group(view, {
  title: words.story,
  sub: source.story.text ? onSite(source.story.title) : ABSENT,
  absent: source.story.text ? "" : `「${words.story}」這一區${ABSENT}，因為還沒有內文。在下面的「內文」寫幾句話就會出現。`,
  names: ["story"],
  body: story,
})}
${group(view, {
  title: words.contact,
  sub: counts.info ? onSite(source.contact.title || "聯絡資訊") : ABSENT,
  absent: counts.info ? "" : `「${words.contact}」這一區${ABSENT}，因為一列資訊都沒有。在下面按「＋ 加一列」，加上電話、地址或營業時間就會出現。`,
  names: ["contact", "info"],
  body: contact,
})}
${missing}
<div class="savebar">
<button type="submit">存起來，看看改了什麼</button>
<p class="muted">存起來不會馬上公開。</p>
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
<a class="quiet" href="/edit/${slug}/discard">放棄修改</a>
</div>
</main>`,
  });
}

// 放棄之前再問一次。真的放棄是這一頁的表單（POST），帶著草稿的時間：別的分頁又存過就不放棄。
// view：{ slug, at, error }
export function discardPage(view, status = 200) {
  const { slug, at } = view;
  return page({
    status,
    form: true,
    title: "放棄修改｜ZeroToLive",
    body: `<main class="edit">
<h1>確定要放棄嗎？</h1>
<p>這次改的內容會全部不見，網站不會變。</p>
${view.error ? `<p class="error" role="alert">${escape(view.error)}</p>` : ""}
<form method="post" action="/edit/${slug}/discard"><input type="hidden" name="at" value="${at}"><button type="submit">確定放棄這次的修改</button></form>
<a class="button secondary" href="/edit/${slug}/review">不放棄，回去看改了什麼</a>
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
