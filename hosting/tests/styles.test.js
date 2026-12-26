// 風格：同一個版型底下，版面真的不一樣的幾種設計。這一份不開伺服器，直接呼叫函式。
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LIMITS, normalize, palettesOf, TEMPLATES } from "../src/content.js";
import { describeChanges, PALETTES as PALETTE_NAMES, parseFields, toFields } from "../src/edit.js";
import { editPage } from "../src/edit-pages.js";
import { generate, samples } from "../src/generate.js";
import { donePage, sitePage } from "../src/pages.js";
import { siteCss } from "../src/site-css.js";
import { MODULES, siteBody } from "../src/site-html.js";
import { defaultStyle, hash, PALETTES, pickStyle, STYLES, stylesOf, THEME } from "../src/styles.js";

const HOME = "http://sites.test";
const SECTIONS = ["features", "items", "gallery", "story", "contact"];
const count = (text, part) => text.split(part).length - 1;
const upload = (n) => `upload:${String(n).padStart(32, "0")}`;
const sample = (template) => structuredClone(samples().find((content) => content.template === template));
// 把上限那麼長的字塞進去：中英混排，也有一整串不會斷的字。
const long = (length) => [..."滿版測試Wide字MAX".repeat(20)].slice(0, length).join("");

// 同一個風格的幾種內容：完整、沒有照片、只有一點點、只有名稱與標題、每一欄都塞到上限。
function variants(style) {
  const { template, palettes } = STYLES[style];
  const base = { ...sample(template), style, palette: palettes[0] };
  const stock = template === "portfolio" ? { hero: "", story: "", gallery: [] } : { hero: `stock:${template}-1`, story: `stock:${template}-2`, gallery: [] };
  const head = (block) => ({ eyebrow: long(LIMITS[block].eyebrow), title: long(LIMITS[block].title), lead: long(LIMITS[block].lead) });
  return {
    full: { ...base, photos: stock, info: [...base.info, { label: "電話", value: "0912-345-678" }] },
    photos: {
      ...base,
      photos: { hero: upload(1), story: upload(2), gallery: [upload(3), upload(4), upload(5)] },
      items: { ...base.items, list: base.items.list.map((item, index) => ({ ...item, photo: index === 1 ? upload(6) : "" })) },
    },
    nophoto: { ...base, photos: { hero: "", story: "", gallery: [] } },
    sparse: { template, style, palette: palettes[0], name: base.name, hero: { headline: [base.hero.headline[0]] }, items: { list: [{ name: base.items.list[0].name }] } },
    bare: { template, style, palette: palettes[0], name: base.name, hero: { headline: base.hero.headline } },
    max: {
      template,
      style,
      palette: palettes.at(-1),
      name: long(LIMITS.name),
      tagline: long(LIMITS.tagline),
      hero: { eyebrow: long(LIMITS.hero.eyebrow), headline: [1, 2, 3].map(() => long(LIMITS.hero.line)), lead: long(LIMITS.hero.lead) },
      features: { ...head("features"), list: [1, 2, 3].map(() => ({ title: long(LIMITS.features.rowTitle), text: long(LIMITS.features.rowText) })) },
      items: {
        ...head("items"),
        list: [1, 2, 3, 4, 5, 6].map((n) => ({ name: long(LIMITS.items.name), icon: "cup", note: long(LIMITS.items.note), text: long(LIMITS.items.text), tags: [1, 2, 3].map(() => long(LIMITS.items.tag)), photo: n === 2 ? upload(7) : "" })),
      },
      story: { eyebrow: long(LIMITS.story.eyebrow), title: long(LIMITS.story.title), quote: [1, 2, 3].map(() => long(LIMITS.story.line)), text: `${long(200)}\n\n${long(200)}` },
      info: [1, 2, 3, 4, 5, 6].map(() => ({ label: long(LIMITS.info.label), value: long(LIMITS.info.value) })),
      contact: { title: long(LIMITS.contact.title), text: long(LIMITS.contact.text) },
      photos: template === "portfolio" ? { hero: "", story: "", gallery: [1, 2, 3, 4, 5, 6].map(upload) } : { ...stock, gallery: [1, 2, 3, 4, 5, 6].map(upload) },
    },
  };
}

// 頁面的骨架：只留標籤與 class，字都拿掉。兩個風格的骨架一樣，就只是換顏色而已。
const skeleton = (html) => (html.match(/<[a-z0-9]+(?: class="[^"]*")?/g) ?? []).map((tag) => tag.replace(/ (?:u|n|l|count)-\d+/g, "")).join("");

describe("風格清單", () => {
  it("每個版型至少兩種風格；每種風格有名稱、一句說明、自己的配色與字體、自己的版面與樣式", () => {
    assert.deepEqual(Object.keys(MODULES).sort(), Object.keys(STYLES).sort());
    for (const template of Object.keys(TEMPLATES)) {
      assert.deepEqual(TEMPLATES[template].styles, stylesOf(template));
      assert.ok(stylesOf(template).length >= 2, template);
      assert.equal(defaultStyle(template), stylesOf(template)[0]);
    }
    const labels = new Set();
    for (const [id, style] of Object.entries(STYLES)) {
      assert.match(id, /^[a-z]+$/);
      assert.ok(Object.hasOwn(TEMPLATES, style.template), id);
      assert.ok(style.label && style.blurb && !labels.has(style.label), id);
      labels.add(style.label);
      assert.ok(style.palettes.length >= 2 && style.palettes.length <= 3, id);
      // 字體只從 Google Fonts 載入，一種風格最多兩個字族。
      assert.match(style.fonts, /^family=[A-Za-z+]+(?::wght@[\d;]+)?(?:&family=[A-Za-z+]+(?::wght@[\d;]+)?)?$/, id);
      assert.deepEqual([...MODULES[id].ORDER].sort(), [...SECTIONS].sort(), id);
      assert.equal(typeof MODULES[id].render, "function");
    }
    // 一種配色只屬於一種風格，每種都有名稱與兩個顏色。
    const owned = Object.values(STYLES).flatMap(({ palettes }) => palettes);
    assert.deepEqual([...owned].sort(), Object.keys(PALETTES).sort());
    assert.equal(new Set(owned).size, owned.length);
    for (const [name, palette] of Object.entries(PALETTES)) {
      assert.ok(palette.label && PALETTE_NAMES[name] === palette.label, name);
      for (const color of [palette.brand, palette.on, THEME[name].brand, THEME[name].on]) assert.match(color, /^#[0-9a-f]{6}$/);
    }
  });

  it("樣式一個風格一份：只有自己那一份的規則，不認得的風格沒有樣式", () => {
    const sheets = Object.keys(STYLES).map((style) => siteCss(style));
    assert.equal(new Set(sheets).size, sheets.length);
    for (const [index, style] of Object.keys(STYLES).entries()) {
      const css = sheets[index];
      assert.ok(css.length > 4000, style);
      assert.doesNotMatch(css, /url\(|@import|https?:|expression\(|<\/?[a-z]/i, style);
      // 每個風格的每種配色都有自己的顏色。
      for (const palette of STYLES[style].palettes) assert.ok(css.includes(`.p-${palette}{`) || css.includes(`.p-${palette},`) || css.includes(`.p-${palette} `), `${style} ${palette}`);
      for (const other of Object.keys(PALETTES).filter((name) => !STYLES[style].palettes.includes(name))) assert.ok(!css.includes(`.p-${other}`), `${style} ${other}`);
      // 動畫只在使用者沒有要求減少動態時才有。
      assert.ok(css.includes("prefers-reduced-motion"), style);
      assert.ok(css.includes("text-wrap:balance"), style);
    }
    for (const bad of ["", "nope", "VERTICAL", "constructor", "__proto__", "toString", undefined, null, 3]) assert.equal(siteCss(bad), null, String(bad));
  });

  it("同一個版型的兩種風格，版面的骨架就不一樣（不是換顏色）", () => {
    for (const template of Object.keys(TEMPLATES)) {
      const pages = stylesOf(template).map((style) => {
        const content = normalize(variants(style).photos);
        return { style, body: siteBody(content, HOME), order: MODULES[style].ORDER.join() };
      });
      for (const a of pages) {
        for (const b of pages) {
          if (a.style >= b.style) continue;
          assert.notEqual(skeleton(a.body), skeleton(b.body), `${a.style} ${b.style}`);
          // 第一個畫面的結構也不一樣。
          const hero = (body) => skeleton(/<section class="hero[\s\S]*?<\/section>/.exec(body)[0]);
          assert.notEqual(hero(a.body), hero(b.body), `${a.style} ${b.style}`);
          assert.notEqual(STYLES[a.style].fonts, STYLES[b.style].fonts);
        }
      }
      // 同一份內容換一種配色，骨架完全一樣：配色只管顏色。
      for (const style of stylesOf(template)) {
        const [first, second] = STYLES[style].palettes.map((palette) => siteBody(normalize({ ...variants(style).photos, palette }), HOME));
        assert.equal(first.replace(/ p-[a-z]+"/, '"'), second.replace(/ p-[a-z]+"/, '"'));
      }
    }
  });
});

describe("每一種風格 × 每一種內容", () => {
  for (const style of Object.keys(STYLES)) {
    const { template } = STYLES[style];
    for (const [name, input] of Object.entries(variants(style))) {
      it(`${STYLES[style].label}（${style}）· ${name}`, async () => {
        const content = normalize(input);
        assert.deepEqual([content.template, content.style], [template, style]);
        assert.deepEqual(normalize(content), content);
        const body = siteBody(content, HOME);
        const page = await sitePage(content, HOME).text();
        assert.ok(page.includes(body));
        assert.ok(body.startsWith(`<div class="site s-${style} t-${template} p-${content.palette}">`));
        // 客戶的網站沒有任何腳本、沒有寫在標籤上的樣式或事件。
        assert.doesNotMatch(page, /<script|<\/script|<style|<iframe|<object|<embed|<base|javascript:/i);
        const bare = (body.match(/<[a-zA-Z][^>]*>/g) ?? []).map((tag) => tag.replace(/"[^"]*"/g, '""')).join("\n");
        assert.doesNotMatch(bare, /\sstyle=|\son[a-z]+=|srcset/i);
        // 頁面只載入這個風格的字體與樣式。
        assert.equal(count(page, 'rel="stylesheet"'), 2);
        assert.ok(page.includes(`href="https://fonts.googleapis.com/css2?${STYLES[style].fonts}&display=swap"`));
        assert.ok(page.includes(`<link rel="stylesheet" href="/_z/site-${style}.css">`));

        // 一個主標題；有內容的區塊才出現，每個都有自己的標題，照這個風格的順序排。
        assert.equal(count(body, "<h1"), 1);
        const expected = {
          features: content.features.list.length > 0,
          items: content.items.list.length > 0,
          gallery: content.photos.gallery.length > 0,
          story: content.story.text !== "",
          contact: content.info.length > 0,
        };
        const seen = [...body.matchAll(/<section class="[a-z -]+" aria-labelledby="([a-z]+)"/g)].map((match) => match[1]);
        assert.deepEqual(seen, MODULES[style].ORDER.filter((id) => expected[id]));
        for (const id of seen) assert.match(body, new RegExp(`<h2 id="${id}"[^>]*>[^<]+</h2>`), id);
        assert.equal(count(body, "<section"), seen.length + 1);
        // 選單與按鈕只帶去真的存在的區塊。
        for (const [, id] of body.matchAll(/href="#([a-z]+)"/g)) assert.ok(id === "top" || seen.includes(id), id);

        // 沒有空的框：沒有內容的標籤一個都沒有（純裝飾的要標 aria-hidden）。
        const visible = body.replace(/<(span|div|i)\b[^>]*aria-hidden="true"[^>]*>(?:\s*<(span|i)\b[^>]*>\s*<\/\2>)*\s*<\/\1>/g, "");
        assert.doesNotMatch(visible, /<(p|h1|h2|h3|ul|ol|dl|dt|dd|li|div|span|a|figure|figcaption|section|header|footer|nav|blockquote)\b[^>]*>\s*<\/\1>/);
        // 照片：有幾張 <img> 就有幾個相框；沒有照片就沒有相框。
        assert.equal(count(body, '<figure class="photo'), count(body, "<img "));
        assert.equal(count(body, "<figure"), count(body, "<img "));
        const stock = [content.photos.hero, content.photos.story].filter((ref) => ref.startsWith("stock:")).length;
        const uploads = [content.photos.hero, content.photos.story, ...content.photos.gallery, ...content.items.list.map((item) => item.photo)].filter((ref) => ref.startsWith("upload:")).length;
        assert.equal(count(body, "<img "), stock + uploads);
        assert.equal(count(body, '<span class="stock-tag">示意圖</span>'), stock);
        assert.equal(count(body, "示意圖"), stock);
        if (template === "portfolio") assert.equal(stock, 0);

        // 客戶寫的每一項都在頁面上：名稱、品項、特色、資訊。
        const esc = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        for (const text of [content.name, ...content.hero.headline, content.hero.lead, ...content.items.list.flatMap((item) => [item.name, item.text, item.note, ...item.tags]), ...content.features.list.flatMap((row) => [row.title, row.text]), ...content.story.quote, ...content.info.map((row) => row.value)]) {
          if (text) assert.ok(body.includes(esc(text)), text);
        }
        // 小圖示只有用得到的風格才畫。
        if (!STYLES[style].icons) assert.equal(count(body, '<svg class="icon"'), 0);
      });
    }
  }
});

describe("生成時挑風格", () => {
  it("同一段話永遠挑到同一種風格與配色；結果一定在清單上", () => {
    assert.equal(hash("小巷咖啡"), hash("小巷咖啡"));
    assert.notEqual(hash("小巷咖啡"), hash("街角咖啡"));
    for (const template of Object.keys(TEMPLATES)) {
      const seen = new Set();
      const colours = new Set();
      for (let n = 0; n < 60; n += 1) {
        const words = `第${n}家店，賣東西和別的東西`;
        const picked = pickStyle(template, words);
        assert.deepEqual(pickStyle(template, words), picked);
        assert.ok(stylesOf(template).includes(picked.style));
        assert.ok(STYLES[picked.style].palettes.includes(picked.palette));
        seen.add(picked.style);
        colours.add(picked.palette);
      }
      // 沒有提示字的時候，每一種風格、每一種配色都輪得到：很像的店不會長得一樣。
      assert.deepEqual([...seen].sort(), [...stylesOf(template)].sort());
      assert.equal(colours.size, TEMPLATES[template].palettes.length);
    }
  });

  it("客戶自己的話裡有提示字，就用對應的風格；提示字只在自己的版型裡算", () => {
    for (const [template, words, style] of [
      ["food", "巷口的居酒屋，賣串燒和啤酒", "night"],
      ["food", "深夜才開的熱炒店", "night"],
      ["food", "親子餐廳，有鬆餅和兒童餐", "pop"],
      ["food", "手搖飲料店", "pop"],
      ["food", "老屋裡的咖啡店", "vertical"],
      ["food", "日式甜點，職人手作", "vertical"],
      ["service", "美甲工作室，放鬆一下", "calm"],
      ["service", "瑜珈教室", "calm"],
      ["service", "水電維修，冷氣安裝", "ticket"],
      ["portfolio", "我是插畫師", "wall"],
      ["portfolio", "陶藝與書法", "wall"],
      ["portfolio", "我是攝影師，也接剪輯", "index"],
      ["portfolio", "前端工程師", "index"],
    ]) {
      assert.equal(pickStyle(template, words).style, style, words);
    }
    // 別的版型的提示字不算數：結果還是自己版型的風格。
    for (const template of Object.keys(TEMPLATES)) {
      for (const words of ["居酒屋", "美甲", "插畫", "親子", "攝影"]) assert.ok(stylesOf(template).includes(pickStyle(template, words).style));
    }
  });

  it("generate()：風格與配色由客戶的話決定，兩家很像的店拿到不一樣的網站", async () => {
    const looks = new Set();
    for (const prompt of ["小巷咖啡，賣手沖咖啡", "街角咖啡，賣拿鐵和蛋糕", "阿明咖啡，賣咖啡", "山腳咖啡店", "轉角的咖啡店，賣咖啡和甜點", "河邊咖啡", "巷口咖啡廳"]) {
      const { content } = await generate({}, { prompt });
      assert.equal(content.template, "food");
      assert.deepEqual({ style: content.style, palette: content.palette }, pickStyle("food", prompt));
      assert.deepEqual((await generate({}, { prompt })).content, content);
      looks.add(`${content.style} ${content.palette}`);
    }
    assert.ok(looks.size >= 4, [...looks].join());
    assert.ok(new Set([...looks].map((look) => look.split(" ")[0])).size >= 2);
    // 對不到範例的也一樣。
    const none = (await generate({}, { prompt: "阿明的店，賣很多東西" })).content;
    assert.deepEqual({ style: none.style, palette: none.palette }, pickStyle("service", "阿明的店，賣很多東西"));
  });

  it("完成頁說得出這是哪一種風格", async () => {
    const content = normalize({ ...sample("food"), style: "night", palette: "wine" });
    const html = await donePage({ content, url: "http://site-abcdefgh.sites.test/" }).text();
    assert.ok(html.includes("餐飲版型，「夜燈」風格"));
  });
});

describe("加風格以前存的內容", () => {
  // 舊的配色名稱已經不在清單上了。
  const OLD = { food: ["terracotta", "forest"], service: ["navy", "teal"], portfolio: ["ink", "plum"] };

  it("沒有 style 的內容照樣畫得出來：用該版型的第一種風格與它的第一種配色", async () => {
    for (const [template, palettes] of Object.entries(OLD)) {
      for (const palette of palettes) {
        const { style: _style, ...old } = { ...sample(template), palette };
        assert.equal(Object.hasOwn(old, "style"), false);
        const content = normalize(JSON.parse(JSON.stringify(old)));
        assert.deepEqual([content.template, content.style, content.palette], [template, defaultStyle(template), STYLES[defaultStyle(template)].palettes[0]]);
        // 其他內容一個字都沒變；再存一次也不會再變。
        const { style, palette: now, ...rest } = content;
        const { palette: before, ...kept } = old;
        assert.deepEqual(rest, kept);
        assert.deepEqual(normalize(content), content);
        const html = await sitePage(content, HOME).text();
        assert.ok(html.includes(`<div class="site s-${style} t-${template} p-${now}">`) && html.includes(content.name));
        assert.ok(before !== now && !html.includes(`p-${before}`));
      }
    }
  });

  it("風格對不上版型、型別不對：一樣換成第一種，不會出錯也不會留白", () => {
    for (const style of ["night", "wall", "", 7, null, ["ticket"], { toString: () => "ticket" }]) {
      const content = normalize({ ...sample("service"), style });
      assert.equal(content.style, style === "ticket" ? "ticket" : defaultStyle("service"));
      assert.ok(siteBody(content, HOME).length > 500);
    }
    // 沒有經過 normalize() 的內容（風格不屬於這個版型）不會畫出別的版型的版面。
    assert.equal(siteBody({ ...normalize(sample("service")), style: "night" }, HOME), "");
  });
});

describe("修改表單換風格", () => {
  const view = (content) => ({ slug: "site-abcdefgh", source: content, basis: "1.0", draft: false, fields: toFields(content), errors: {} });
  const submit = (content, change = {}) => parseFields(new URLSearchParams({ ...toFields(content), ...change }), content);

  it("表單有「風格」：這個版型的每一種都是一張卡片（名稱加一句說明），沒有腳本；配色照風格分組", async () => {
    for (const template of Object.keys(TEMPLATES)) {
      const content = normalize({ ...sample(template), style: stylesOf(template)[1], palette: STYLES[stylesOf(template)[1]].palettes[1] });
      const html = await editPage(view(content)).text();
      assert.doesNotMatch(html, /<script|\son[a-z]+=|\sstyle=|javascript:/i);
      assert.deepEqual([...html.matchAll(/name="style" value="([a-z]+)"( checked)?/g)].map((match) => [match[1], Boolean(match[2])]), stylesOf(template).map((id) => [id, id === content.style]));
      for (const id of stylesOf(template)) {
        assert.ok(html.includes(`<strong>${STYLES[id].label}</strong><small>${STYLES[id].blurb}</small>`), id);
        // 每種風格自己的配色一組，名稱是白話。
        const group = new RegExp(`<fieldset class="choices pal pal-${id}"[\\s\\S]*?</fieldset>`).exec(html)?.[0] ?? "";
        assert.deepEqual([...group.matchAll(/name="palette" value="([a-z]+)"/g)].map((match) => match[1]), STYLES[id].palettes, id);
        for (const palette of STYLES[id].palettes) assert.ok(group.includes(PALETTE_NAMES[palette]), palette);
      }
      // 別的版型的風格不在表單上；選中的配色只有一個。
      for (const id of Object.keys(STYLES).filter((name) => !stylesOf(template).includes(name))) assert.ok(!html.includes(`value="${id}"`), id);
      assert.equal(count(html, `name="palette" value="${content.palette}" checked`), 1);
      assert.equal(count(html.replace(/name="style"[^>]*checked/g, ""), " checked>") + count(html, "checked>") >= 1, true);
    }
  });

  it("原樣送回來一個字都不變；每一種風格都一樣", () => {
    for (const style of Object.keys(STYLES)) {
      for (const palette of STYLES[style].palettes) {
        const content = normalize({ ...variants(style).photos, palette });
        const parsed = submit(content);
        assert.deepEqual(parsed.errors, {});
        assert.deepEqual(normalize(parsed.content), content);
        assert.deepEqual(describeChanges(content, normalize(parsed.content)), []);
      }
    }
  });

  it("換風格：內容不變，配色換成新風格的第一種（原本的配色它沒有）；換回來也一樣", () => {
    for (const template of Object.keys(TEMPLATES)) {
      const [from, to] = stylesOf(template);
      const before = normalize({ ...variants(from).photos, palette: STYLES[from].palettes[1] });
      // 瀏覽器會把原本選的配色一起送回來：那個配色不屬於新的風格。
      const parsed = submit(before, { style: to });
      assert.deepEqual(parsed.errors, {});
      const after = normalize(parsed.content);
      assert.deepEqual(after, { ...before, style: to, palette: STYLES[to].palettes[0] });
      assert.deepEqual(palettesOf(after), STYLES[to].palettes);
      const lines = describeChanges(before, after).flatMap((group) => group.lines);
      assert.deepEqual(lines, [
        `整個網站的風格從「${STYLES[from].label}」換成「${STYLES[to].label}」：版面、字體和照片的排法都會不一樣，內容不變`,
        `配色從「${PALETTE_NAMES[before.palette]}」改成「${PALETTE_NAMES[after.palette]}」`,
      ]);
      // 同時選了新風格自己的配色：照選的。
      const chosen = normalize(submit(before, { style: to, palette: STYLES[to].palettes[1] }).content);
      assert.deepEqual([chosen.style, chosen.palette], [to, STYLES[to].palettes[1]]);
      // 換回來：內容和一開始一樣，只有配色回到第一種。
      const back = normalize(submit(after, { style: from }).content);
      assert.deepEqual(back, { ...before, palette: STYLES[from].palettes[0] });
      // 換了風格，頁面載入的是新風格那一份樣式（網址不同，不會拿到快取裡舊的那一份）。
      assert.notEqual(siteBody(before, HOME), siteBody(after, HOME));
    }
  });

  it("不在清單上的風格、別的版型的風格：不換，原本的留著", () => {
    const content = normalize({ ...sample("food"), style: "night", palette: "wine" });
    for (const style of ["", "nope", "ticket", "wall", "NIGHT", "<script>", "constructor", "__proto__"]) {
      const parsed = normalize(submit(content, { style }).content);
      assert.deepEqual([parsed.style, parsed.palette], ["night", "wine"], style);
    }
    // 風格沒換、配色亂填：配色也留著。
    for (const palette of ["", "washi", "signal", "#ff0000"]) assert.equal(normalize(submit(content, { palette }).content).palette, "wine", palette);
  });

  it("換了風格之後，網頁連到新風格的樣式與字體", async () => {
    const before = normalize({ ...sample("food"), style: "vertical" });
    const after = normalize(submit(before, { style: "pop" }).content);
    const [old, now] = await Promise.all([sitePage(before, HOME).text(), sitePage(after, HOME).text()]);
    assert.ok(old.includes('href="/_z/site-vertical.css"') && !old.includes("site-pop.css"));
    assert.ok(now.includes('href="/_z/site-pop.css"') && !now.includes("site-vertical.css"));
    assert.ok(now.includes(STYLES.pop.fonts) && !now.includes(STYLES.vertical.fonts));
    assert.notEqual(siteCss("vertical"), siteCss("pop"));
  });
});
