import { LIMITS, TEMPLATES, text } from "./content.js";
import { ICONS } from "./icons.js";
import { alternatives, AXES, describe, hash, palettesFor, shapeKey } from "./look.js";
import { KIND_LABELS, PALETTES as PALETTE_DATA } from "./palettes.js";

// 修改網站的表單：內容 ↔ 表單欄位，以及「這次改了什麼」的清單。都是純函式，不碰資料庫。
//
// 表單沒有任何照片的欄位。品項的照片跟著「第幾格」走：第 N 格原本是哪個品項，它的照片就留在那一格，
// 換順序時一起移動（parseFields() 從原本的內容拿，不看表單）；saveDraft() 會再檢查一次。
// 表單欄位的名稱：name、tagline、look、palette.<格>、hero.*、features.*、features.<格>.*、items.*、items.<格>.*、
// story.*、contact.*、info.<格>.*、missing.<格>.drop、basis。
// 資訊列的「項目」是下拉選單（info.<格>.label：INFO_LABELS 其中一個，或 "custom"），選「自己寫」時才看 info.<格>.custom。

const L = LIMITS;

// 每個版型對各區塊的叫法，和網站選單上的字一樣。
export const WORDS = {
  food: { features: "特色", items: "品項", story: "故事", contact: "來店資訊" },
  service: { features: "特色", items: "服務項目", story: "關於我們", contact: "聯絡" },
  portfolio: { features: "合作方式", items: "接案項目", story: "關於我", contact: "聯絡" },
};

// 配色給客戶看的名稱（資料在 src/palettes.js）。
export const PALETTES = Object.fromEntries(Object.entries(PALETTE_DATA).map(([name, { label }]) => [name, label]));

export const ICON_NAMES = {
  cup: "杯子",
  bun: "麵包",
  swirl: "捲捲",
  bowl: "碗",
  leaf: "葉子",
  sparkle: "亮晶晶",
  calendar: "行事曆",
  box: "箱子",
  snow: "雪花",
  home: "房子",
  book: "書",
  pencil: "鉛筆",
  gift: "禮物",
  camera: "相機",
  tool: "工具",
  star: "星星",
};

// 資訊列的項目可以直接選的幾種。前四種加上「聯絡方式」，內容寫對了網站上會變成可以點的連結（src/site-html.js 的 CONTACT_LABELS）。
export const INFO_LABELS = ["電話", "LINE", "IG", "Email", "地址", "營業時間", "公休日", "服務地區", "服務時間", "聯絡方式"];
// 下拉選單裡「自己寫」的值。不會和上面的項目撞在一起：原本的項目不在清單裡的，一律用它帶著原本的字。
export const CUSTOM = "custom";

const range = (count) => Array.from({ length: count }, (_, index) => index);

// 區塊開頭的三個欄位（小字、標題、說明）。
const HEADS = { eyebrow: "標題上面的小字", title: "標題", lead: "標題下面的說明" };

// 不在清單裡的文字欄位：[欄位名稱, 上限, 怎麼從內容拿, 錯誤訊息用的名稱, 可不可以分段]
const scalars = (words) => [
  ["name", L.name, (c) => c.name, "名稱"],
  ["tagline", L.tagline, (c) => c.tagline, "一句話介紹"],
  ["hero.eyebrow", L.hero.eyebrow, (c) => c.hero.eyebrow, "主標題上面的小字"],
  ...range(L.hero.lines).map((i) => [`hero.headline.${i}`, L.hero.line, (c) => c.hero.headline[i] ?? "", `主標題第 ${i + 1} 行`]),
  ["hero.lead", L.hero.lead, (c) => c.hero.lead, "主標題下面的介紹"],
  ...["features", "items"].flatMap((block) => Object.entries(HEADS).map(([key, label]) => [`${block}.${key}`, L[block][key], (c) => c[block][key], `「${words[block]}」的${label}`])),
  ["story.eyebrow", L.story.eyebrow, (c) => c.story.eyebrow, `「${words.story}」的標題上面的小字`],
  ["story.title", L.story.title, (c) => c.story.title, `「${words.story}」的標題`],
  ...range(L.story.lines).map((i) => [`story.quote.${i}`, L.story.line, (c) => c.story.quote[i] ?? "", `「${words.story}」的金句第 ${i + 1} 行`]),
  ["story.text", L.story.text, (c) => c.story.text, `「${words.story}」的內文`, true],
  ["contact.title", L.contact.title, (c) => c.contact.title, `「${words.contact}」的標題`],
  ["contact.text", L.contact.text, (c) => c.contact.text, `「${words.contact}」的說明`],
];

// 「換一個樣子」可以選的幾個：現在的樣子，加上替這個網站準備好的六個（src/look.js 的 alternatives()，只跟版型與名稱有關，
// 所以每次打開看到的都是同一批）。每一個都是合規的整組搭配，客戶不用自己一軸一軸選。
// 回傳 [{ slot, key, look, palette, now, title, sub, palettes }]：
// - slot：配色那一組欄位的名稱（palette.<slot>）："now" 是現在的樣子，其餘是 a–f。現在的樣子剛好是準備好的其中一個時，就用它的那一格。
// - palette：這個樣子預設的配色（現在的樣子就是現在的配色）；palettes：可以改選的幾個（都和這個樣子搭得起來）。
const PALETTE_CHOICES = 6;
export function lookChoices(source) {
  const { template } = source;
  const own = shapeKey(template, source.look);
  const ready = alternatives(template, `${template}｜${source.name}`, 6).map((entry, index) => ({ ...entry, slot: "abcdef"[index], key: shapeKey(template, entry.look) }));
  const list = ready.some((entry) => entry.key === own) ? ready : [{ look: source.look, palette: source.palette, slot: "now", key: own }, ...ready];
  return list.map((entry) => {
    const now = entry.key === own;
    const palette = now ? source.palette : entry.palette;
    // 可以改選的配色：預設的那個，再加上幾個搭得起來的；淺色、深色、鮮豔的盡量都有。順序固定（跟著樣子算）。
    const rest = palettesFor(template, entry.look)
      .filter((id) => id !== palette)
      .sort((a, b) => hash(`${entry.key}${a}`) - hash(`${entry.key}${b}`));
    const kinds = [...new Set(rest.map((id) => PALETTE_DATA[id].kind))];
    const spread = [];
    for (let round = 0; spread.length < Math.min(rest.length, PALETTE_CHOICES - 1); round += 1) {
      const kind = kinds[round % kinds.length];
      const next = rest.find((id) => PALETTE_DATA[id].kind === kind && !spread.includes(id));
      if (next) spread.push(next);
    }
    return {
      slot: entry.slot,
      key: entry.key,
      look: entry.look,
      palette,
      now,
      title: `${AXES.hero[entry.look.hero].label}、${AXES.items[entry.look.items].label}`,
      sub: [KIND_LABELS[PALETTE_DATA[palette].kind], AXES.type[entry.look.type].label, AXES.detail[entry.look.detail].label].join("・"),
      palettes: [palette, ...spread],
    };
  });
}

// 「排在第幾個」預設的值：已經有內容的格子是它自己的位置；空的格子（新加的）排在最後面。
const place = (slot, count) => String(Math.min(slot, count) + 1);

// 內容 → 表單欄位（全部是字串）。空的格子也有欄位，順序預設見 place()。
export function toFields(content) {
  const choices = lookChoices(content);
  const fields = { look: choices.find((choice) => choice.now).key };
  for (const choice of choices) fields[`palette.${choice.slot}`] = choice.palette;
  for (const [name, , get] of scalars(WORDS[content.template])) fields[name] = get(content);
  for (const i of range(L.features.rows)) {
    const row = content.features.list[i];
    Object.assign(fields, { [`features.${i}.title`]: row?.title ?? "", [`features.${i}.text`]: row?.text ?? "", [`features.${i}.order`]: place(i, content.features.list.length) });
  }
  for (const i of range(L.items.rows)) {
    const row = content.items.list[i];
    Object.assign(fields, {
      [`items.${i}.name`]: row?.name ?? "",
      [`items.${i}.note`]: row?.note ?? "",
      [`items.${i}.text`]: row?.text ?? "",
      [`items.${i}.icon`]: row?.icon ?? "",
      [`items.${i}.order`]: place(i, content.items.list.length),
    });
    for (const t of range(L.items.tags)) fields[`items.${i}.tag.${t}`] = row?.tags[t] ?? "";
  }
  for (const i of range(L.info.rows)) {
    const row = content.info[i];
    const preset = !row || INFO_LABELS.includes(row.label);
    Object.assign(fields, {
      [`info.${i}.label`]: preset ? (row?.label ?? "") : CUSTOM,
      [`info.${i}.custom`]: preset ? "" : row.label,
      [`info.${i}.value`]: row?.value ?? "",
      [`info.${i}.order`]: place(i, content.info.length),
    });
  }
  return fields;
}

// 依「排在第幾個」排序。兩列填了同一個數字時，往前搬的排前面、往後搬的排後面，沒動的在中間，
// 所以只改一列的數字，那一列就會剛好落在那個位置。「有沒有動」是和表單預設的值（home，見 place()）比：
// 新加的幾列預設都是「最後面」，沒動的話照格子的順序排。
function arrange(rows) {
  const moved = (row) => (row.order < row.home ? 0 : row.order > row.home ? 2 : 1);
  return [...rows].sort((a, b) => a.order - b.order || moved(a) - moved(b) || a.slot - b.slot);
}

// 送出的表單 → { fields, errors, cleaned, content }。
// - fields：客戶送來的字（原樣，只切到合理的長度），出錯時照樣放回表單。
// - errors：{ 欄位名稱: 說明 }。有任何一個就不存檔，請客戶改：太長（說出上限與現在幾個字）、少了一定要有的、一列只填一半。
// - cleaned：有欄位夾了看不見的字元或控制字元，已經拿掉（照樣存，但要告訴客戶）。
// - content：組好的內容，交給 saveDraft()（它會再過 normalize()）。照片只從 source（表單畫出來時的那份內容）拿。
export function parseFields(form, source) {
  const fields = {};
  const errors = {};
  let cleaned = false;
  const read = (name, max, label, multiline = false) => {
    const raw = (form.get(name) ?? "").slice(0, 4000);
    fields[name] = raw;
    const tidy = text(raw, 4000, { multiline });
    const plain = multiline
      ? raw.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
      : raw.replace(/\s+/g, " ").trim();
    if (tidy !== plain.normalize("NFC")) cleaned = true;
    const length = [...tidy].length;
    if (length > max) errors[name] = `${label}最多 ${max} 個字，現在是 ${length} 個字。請寫短一點。`;
    return tidy;
  };
  const order = (name, slot, rows, count) => {
    const raw = form.get(name) ?? "";
    const value = /^\d$/.test(raw) && Number(raw) >= 1 && Number(raw) <= rows ? Number(raw) : Math.min(slot, count) + 1;
    fields[name] = String(value);
    return value;
  };
  const flag = (name) => {
    const on = form.get(name) === "1";
    if (on) fields[name] = "1";
    return on;
  };

  const words = WORDS[source.template];
  const value = {};
  for (const [name, max, , label, multiline] of scalars(words)) value[name] = read(name, max, label, multiline);
  if (!value.name) errors.name = "名稱一定要寫。";
  if (!range(L.hero.lines).some((i) => value[`hero.headline.${i}`])) errors["hero.headline.0"] = "主標題至少要寫一行。";

  // 樣子：只能是表單上那幾個（現在的，加上準備好的六個），其他的值當作沒換。
  // 配色：看「選到的那個樣子」底下選了哪一個，而且要是那一組裡有的；不然用那個樣子預設的配色。
  const choices = lookChoices(source);
  for (const choice of choices) {
    const picked = form.get(`palette.${choice.slot}`);
    fields[`palette.${choice.slot}`] = choice.palettes.includes(picked) ? picked : choice.palette;
  }
  const chosen = choices.find((choice) => choice.key === form.get("look")) ?? choices.find((choice) => choice.now);
  fields.look = chosen.key;
  const look = chosen.look;
  const palette = fields[`palette.${chosen.slot}`];

  const features = [];
  for (const slot of range(L.features.rows)) {
    const label = `「${words.features}」第 ${slot + 1} 項`;
    const row = { slot, title: read(`features.${slot}.title`, L.features.rowTitle, `${label}的標題`), text: read(`features.${slot}.text`, L.features.rowText, `${label}的說明`), order: order(`features.${slot}.order`, slot, L.features.rows, source.features.list.length), home: Math.min(slot, source.features.list.length) + 1 };
    if (flag(`features.${slot}.remove`) || (!row.title && !row.text)) continue;
    if (!row.title) errors[`features.${slot}.title`] = `${label}少了標題。標題和說明都要寫；不要這一項，就把兩格都清空。`;
    if (!row.text) errors[`features.${slot}.text`] = `${label}少了說明。標題和說明都要寫；不要這一項，就把兩格都清空。`;
    features.push(row);
  }

  const items = [];
  for (const slot of range(L.items.rows)) {
    const label = `「${words.items}」第 ${slot + 1} 項`;
    const row = {
      slot,
      name: read(`items.${slot}.name`, L.items.name, `${label}的名稱`),
      note: read(`items.${slot}.note`, L.items.note, `${label}的補充`),
      text: read(`items.${slot}.text`, L.items.text, `${label}的說明`),
      tags: range(L.items.tags).map((t) => read(`items.${slot}.tag.${t}`, L.items.tag, `${label}的標籤 ${t + 1}`)).filter(Boolean),
      order: order(`items.${slot}.order`, slot, L.items.rows, source.items.list.length), home: Math.min(slot, source.items.list.length) + 1,
      // 照片不看表單：這一格原本的品項有照片，就跟著它。
      photo: source.items.list[slot]?.photo ?? "",
    };
    const icon = form.get(`items.${slot}.icon`) ?? "";
    row.icon = ICONS.includes(icon) ? icon : "";
    fields[`items.${slot}.icon`] = row.icon;
    if (flag(`items.${slot}.remove`) || (!row.name && !row.note && !row.text && !row.tags.length)) continue;
    if (!row.name) errors[`items.${slot}.name`] = `${label}少了名稱。不要這一項，就把這一項的每一格都清空。`;
    items.push(row);
  }

  const info = [];
  for (const slot of range(L.info.rows)) {
    const label = `資訊第 ${slot + 1} 列`;
    // 項目：下拉選單選的那一個；選「自己寫」才看旁邊那一格（沒選「自己寫」時那一格寫了什麼都不管）。清單以外的值當作沒選。
    const picked = form.get(`info.${slot}.label`) ?? "";
    const kind = picked === CUSTOM || INFO_LABELS.includes(picked) ? picked : "";
    fields[`info.${slot}.label`] = kind;
    const custom = kind === CUSTOM ? read(`info.${slot}.custom`, L.info.label, `${label}自己寫的項目`) : "";
    if (kind !== CUSTOM) fields[`info.${slot}.custom`] = (form.get(`info.${slot}.custom`) ?? "").slice(0, 4000);
    const row = { slot, label: kind === CUSTOM ? custom : kind, value: read(`info.${slot}.value`, L.info.value, `${label}的內容`), order: order(`info.${slot}.order`, slot, L.info.rows, source.info.length), home: Math.min(slot, source.info.length) + 1 };
    if (flag(`info.${slot}.remove`) || (!kind && !row.value)) continue;
    if (!kind) errors[`info.${slot}.label`] = `${label}還沒選項目（例如「電話」「地址」）。不要這一列，就把內容清空。`;
    else if (!row.label) errors[`info.${slot}.custom`] = `${label}選了「自己寫」，但是還沒寫項目的名稱。`;
    if (!row.value) errors[`info.${slot}.value`] = `${label}少了內容。不要這一列，就把項目改回「請選擇」。`;
    info.push(row);
  }

  const missing = source.missing.filter((_, index) => !flag(`missing.${index}.drop`));

  const head = (block) => ({ eyebrow: value[`${block}.eyebrow`], title: value[`${block}.title`], lead: value[`${block}.lead`] });
  const content = {
    template: source.template,
    look,
    palette,
    name: value.name,
    tagline: value.tagline,
    hero: { eyebrow: value["hero.eyebrow"], headline: range(L.hero.lines).map((i) => value[`hero.headline.${i}`]).filter(Boolean), lead: value["hero.lead"] },
    features: { ...head("features"), list: arrange(features).map((row) => ({ title: row.title, text: row.text })) },
    items: { ...head("items"), list: arrange(items).map((row) => ({ name: row.name, icon: row.icon, note: row.note, text: row.text, tags: row.tags, photo: row.photo })) },
    story: { eyebrow: value["story.eyebrow"], title: value["story.title"], quote: range(L.story.lines).map((i) => value[`story.quote.${i}`]).filter(Boolean), text: value["story.text"] },
    info: arrange(info).map((row) => ({ label: row.label, value: row.value })),
    contact: { title: value["contact.title"], text: value["contact.text"] },
    photos: source.photos,
    missing,
  };
  return { fields, errors, cleaned, content };
}

// 表單是照著舊的內容畫的（別的分頁又存過一次）：不存檔，但是把客戶剛剛打的字留在重新畫的表單裡。
// submitted：parseFields() 讀到的欄位；fresh：最新的內容。回傳 { fields, items }：
// - 提醒清單的勾勾不留（它是照「第幾項」勾的，最新的清單可能已經不是那幾項）。
// - 品項：照片跟著「第幾格」走，而重新畫的表單是照最新的內容配照片。所以最新的內容裡有品項放了照片、
//   而且送來的品項名稱和最新的對不起來時，整區「品項」換成最新的內容（items: "reset"），
//   不會把照片默默配到另一個品項上；沒有照片牽涉在內時留著客戶打的字，只提醒他那一區不一樣（items: "differ"）。
export function carryOver(submitted, fresh) {
  const latest = toFields(fresh);
  const fields = { ...latest };
  for (const [name, value] of Object.entries(submitted)) if (!name.startsWith("missing.")) fields[name] = value;
  const names = (from) => range(L.items.rows).map((i) => (from[`items.${i}.remove`] === "1" ? "" : text(from[`items.${i}.name`] ?? "", 4000)));
  const same = names(submitted).join("\n") === names(latest).join("\n");
  if (same) return { fields, items: "same" };
  if (!fresh.items.list.some((item) => item.photo)) return { fields, items: "differ" };
  for (const name of Object.keys(fields)) if (/^items\.\d/.test(name)) delete fields[name];
  for (const [name, value] of Object.entries(latest)) if (/^items\.\d/.test(name)) fields[name] = value;
  return { fields, items: "reset" };
}

// ---------- 這次改了什麼 ----------

const short = (value) => {
  const flat = value.replace(/\s+/g, " ");
  return [...flat].length > 48 ? `${[...flat].slice(0, 48).join("")}…` : flat;
};
const q = (value) => `「${short(value)}」`;

function changed(label, before, after) {
  if (before === after) return [];
  if (!before) return [`加上${label}：${q(after)}`];
  if (!after) return [`${label}清空了（原本是${q(before)}）`];
  return [`${label}從${q(before)}改成${q(after)}`];
}

// 把舊的和新的清單配對：先配名稱一樣的；剩下的，位置一樣就當作同一項改了名稱；其餘是拿掉的與新加的。
function match(olds, news, key) {
  const taken = new Set();
  const pairs = [];
  olds.forEach((old, i) => {
    const j = news.findIndex((entry, at) => !taken.has(at) && entry[key] === old[key]);
    if (j >= 0) {
      taken.add(j);
      pairs.push([i, j]);
    }
  });
  const same = new Set(pairs.map(([i]) => i));
  const renamed = olds.map((_, i) => i).filter((i) => !same.has(i) && i < news.length && !taken.has(i));
  for (const i of renamed) {
    taken.add(i);
    pairs.push([i, i]);
  }
  const kept = new Set(pairs.map(([i]) => i));
  pairs.sort((a, b) => a[0] - b[0]);
  return { pairs, removed: olds.filter((_, i) => !kept.has(i)), added: news.filter((_, j) => !taken.has(j)) };
}

// detail(row)：新加的那一項除了名稱還寫了什麼（「加了「電話」：0912-345-678」）。
function listChanges(key, keyLabel, fields, olds, news, detail, gone = () => "") {
  const kind = "";
  const lines = [];
  const { pairs, removed, added } = match(olds, news, key);
  for (const row of removed) lines.push(`拿掉了${kind}${q(row[key])}${gone(row)}`);
  for (const row of added) lines.push(`加了${kind}${q(row[key])}${detail(row) ? `：${short(detail(row))}` : ""}`);
  for (const [i, j] of pairs) {
    const [old, next] = [olds[i], news[j]];
    if (old[key] !== next[key]) lines.push(`${kind}${q(old[key])}的${keyLabel}改成${q(next[key])}`);
    for (const [field, label, show = (value) => value] of fields) lines.push(...changed(`${kind}${q(next[key])}的${label}`, show(old[field]), show(next[field])));
  }
  if (pairs.some(([, j], at) => at > 0 && j < pairs[at - 1][1])) lines.push(`順序換了，現在是：${news.map((row) => row[key]).join("、")}`);
  return lines;
}

// 草稿和公開的那一版差在哪裡。回傳 [{ title, lines }]，只列有改的區塊；字都還沒經過 escape()。
export function describeChanges(before, after) {
  const words = WORDS[after.template];
  const head = (block) => Object.entries(HEADS).flatMap(([key, label]) => changed(label, before[block][key], after[block][key]));
  const groups = [
    {
      title: "基本資料",
      lines: [
        ...changed("名稱", before.name, after.name),
        ...changed("一句話介紹", before.tagline, after.tagline),
        ...(shapeKey(before.template, before.look) === shapeKey(after.template, after.look)
          ? []
          : [`整個網站換一個樣子：從「${describe(before.look, before.palette)}」換成「${describe(after.look, after.palette)}」。版面、字體和照片的排法都會不一樣，內容不變`]),
        ...(before.palette === after.palette ? [] : [`配色從「${PALETTES[before.palette]}」改成「${PALETTES[after.palette]}」`]),
      ],
    },
    {
      title: "第一個畫面",
      lines: [
        ...changed("主標題上面的小字", before.hero.eyebrow, after.hero.eyebrow),
        ...changed("主標題", before.hero.headline.join("／"), after.hero.headline.join("／")),
        ...changed("主標題下面的介紹", before.hero.lead, after.hero.lead),
      ],
    },
    {
      title: words.features,
      lines: [...head("features"), ...listChanges("title", "標題", [["text", "說明"]], before.features.list, after.features.list, (row) => row.text)],
    },
    {
      title: words.items,
      lines: [
        ...head("items"),
        ...listChanges(
          "name",
          "名稱",
          [
            ["note", "補充"],
            ["text", "說明"],
            ["tags", "標籤", (tags) => tags.join("、")],
            ["icon", "小圖示", (icon) => ICON_NAMES[icon] ?? ""],
          ],
          before.items.list,
          after.items.list,
          (row) => [row.note, row.text, row.tags.join("、")].filter(Boolean).join("／"),
          (row) => (row.photo ? "（它的照片也會一起從網站上拿掉）" : ""),
        ),
      ],
    },
    {
      title: words.story,
      lines: [
        ...changed("標題上面的小字", before.story.eyebrow, after.story.eyebrow),
        ...changed("標題", before.story.title, after.story.title),
        ...(after.template === "portfolio" ? [] : changed("金句", before.story.quote.join("／"), after.story.quote.join("／"))),
        ...changed("內文", before.story.text, after.story.text),
      ],
    },
    {
      title: words.contact,
      lines: [
        ...changed("標題", before.contact.title, after.contact.title),
        ...changed("說明", before.contact.text, after.contact.text),
        ...listChanges("label", "項目", [["value", "內容"]], before.info, after.info, (row) => row.value),
      ],
    },
    {
      title: "提醒清單",
      lines: before.missing.filter((entry) => !after.missing.includes(entry)).map((entry) => `不再提醒${q(entry)}`),
    },
  ];
  return groups.filter((group) => group.lines.length);
}
