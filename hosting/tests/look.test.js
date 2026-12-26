// 樣子（look）：一個網站的長相是十一個軸加一個配色組起來的，不是一整套寫死的風格。這一份不開伺服器，直接呼叫函式。
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LIMITS, normalize, palettesOf, TEMPLATES } from "../src/content.js";
import { describeChanges, lookChoices, parseFields, toFields } from "../src/edit.js";
import { editPage } from "../src/edit-pages.js";
import { generate, samples } from "../src/generate.js";
import { AXES, AXIS_IDS, alternatives, compose, CUES, defaultLook, describe as describeLook, distance, LEGACY, lookKey, optionsOf, palettesFor, parseKey, problem, RULES, settle, shapeKey, valid } from "../src/look.js";
import { donePage, sitePage } from "../src/pages.js";
import { contrast, PALETTE_IDS, PALETTES, SURFACES, THEME } from "../src/palettes.js";
import { siteCss, siteCssFor, siteCssPath } from "../src/site-css.js";
import { PARTS, siteBody } from "../src/site-html.js";
import { DETAIL_CSS, PHOTO_CSS, TYPE_CSS } from "../src/site/base.js";
import worker from "../src/index.js";

const HOME = "http://sites.test";
const TEMPLATE_IDS = Object.keys(TEMPLATES);
const count = (text, part) => text.split(part).length - 1;
const upload = (n) => `upload:${String(n).padStart(32, "0")}`;
const sample = (template) => structuredClone(samples().find((content) => content.template === template));
const long = (length) => [..."滿版測試Wide字MAX".repeat(20)].slice(0, length).join("");
const seedOf = (template, index) => `${template} 第 ${index} 家店 ${index * 7919}`;
const kindOf = (palette) => PALETTES[palette].kind;

// 每個版型的一批樣子：照種子組出來的，再補到每一軸的每個選項至少出現一次。
function batch(template, size) {
  const list = [];
  const seen = new Set();
  const add = (entry) => {
    const key = lookKey(template, entry.look, entry.palette);
    if (!seen.has(key)) list.push(entry);
    seen.add(key);
  };
  for (let index = 0; index < size; index += 1) add(compose(template, seedOf(template, index)));
  for (const axis of AXIS_IDS) {
    for (const id of optionsOf(template, axis)) {
      if (list.some((entry) => entry.look[axis] === id)) continue;
      for (let index = 0; index < 4000; index += 1) {
        const entry = compose(template, `補${axis}${id}${index}`);
        if (entry.look[axis] === id) {
          add(entry);
          break;
        }
      }
    }
  }
  return list;
}

// 同一個樣子的幾種內容：完整、客戶自己的照片、沒有照片、只有一點點、只有名稱與標題、每一欄都塞到上限。
function variants(template, { look, palette }) {
  const base = { ...sample(template), look, palette };
  const stock = template === "portfolio" ? { hero: "", story: "", gallery: [] } : { hero: `stock:${template}-1`, story: `stock:${template}-2`, gallery: [] };
  const head = (block) => ({ eyebrow: long(LIMITS[block].eyebrow), title: long(LIMITS[block].title), lead: long(LIMITS[block].lead) });
  return {
    full: { ...base, photos: stock, info: [...base.info, { label: "電話", value: "0900-000-000" }] },
    photos: {
      ...base,
      photos: { hero: upload(1), story: upload(2), gallery: [upload(3), upload(4), upload(5)] },
      items: { ...base.items, list: base.items.list.map((item, index) => ({ ...item, photo: index === 1 ? upload(6) : "" })) },
    },
    nophoto: { ...base, photos: { hero: "", story: "", gallery: [] } },
    sparse: { template, look, palette, name: base.name, hero: { headline: [base.hero.headline[0]] }, items: { list: [{ name: base.items.list[0].name }] } },
    bare: { template, look, palette, name: base.name, hero: { headline: base.hero.headline } },
    max: {
      template,
      look,
      palette,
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

describe("軸與選項", () => {
  it("每一軸的選項夠多，每個版型都有得選；代號只有小寫英文", () => {
    const least = { hero: 6, items: 4, features: 4, story: 3, contact: 3, gallery: 3, order: 5, rhythm: 3, type: 6, photo: 4, detail: 4 };
    assert.deepEqual(AXIS_IDS, Object.keys(least));
    for (const [axis, minimum] of Object.entries(least)) {
      assert.ok(Object.keys(AXES[axis]).length >= minimum, axis);
      for (const [id, option] of Object.entries(AXES[axis])) {
        assert.match(id, /^[a-z]+$/, id);
        assert.ok(option.label && option.for.length > 0 && option.for.every((template) => TEMPLATE_IDS.includes(template)), `${axis}.${id}`);
      }
    }
    for (const template of TEMPLATE_IDS) {
      assert.ok(optionsOf(template, "hero").length >= 4, template);
      assert.ok(optionsOf(template, "order").length >= 3, template);
      for (const axis of AXIS_IDS) assert.ok(optionsOf(template, axis).length >= 3, `${template} ${axis}`);
    }
    assert.ok(PALETTE_IDS.length >= 10);
    for (const kind of ["light", "dark", "sat"]) assert.ok(PALETTE_IDS.filter((id) => kindOf(id) === kind).length >= 3, kind);
  });

  it("每個選項都有自己的版面與樣式；樣式只認自己的 class", () => {
    const prefix = { hero: ".h-", items: ".i-", features: ".f-", story: ".y-", contact: ".c-", gallery: ".g-" };
    for (const [axis, start] of Object.entries(prefix)) {
      assert.deepEqual(Object.keys(PARTS[axis]).sort(), Object.keys(AXES[axis]).sort(), axis);
      for (const [id, part] of Object.entries(PARTS[axis])) {
        assert.equal(typeof part.html, "function", `${axis}.${id}`);
        assert.ok(part.css.includes(`${start}${id}`), `${axis}.${id}`);
        // 每一條規則都掛在自己的 class 底下，不會改到別的區塊。
        for (const block of part.css.replace(/@media[^{]+\{/g, "").split("}")) {
          const selector = block.split("{")[0].trim();
          if (selector && !/^\.[nul]-\d+$/.test(selector)) assert.ok(selector.includes(`${start}${id}`), `${axis}.${id}: ${selector}`);
        }
      }
    }
    assert.deepEqual(Object.keys(TYPE_CSS).sort(), Object.keys(AXES.type).sort());
    assert.deepEqual(Object.keys(DETAIL_CSS).sort(), Object.keys(AXES.detail).sort());
    assert.deepEqual(Object.keys(PHOTO_CSS).sort(), Object.keys(AXES.photo).sort());
  });

  it("字體：每一種是 Google Fonts 的繁體中文字體，一頁最多兩個家族", () => {
    const known = ["Noto+Serif+TC", "Noto+Sans+TC", "Cactus+Classical+Serif", "Chiron+GoRound+TC", "Chocolate+Classical+Sans", "LXGW+WenKai+TC"];
    for (const [id, { fonts }] of Object.entries(AXES.type)) {
      const families = [...fonts.matchAll(/family=([^:&]+)/g)].map((match) => match[1]);
      assert.ok(families.length >= 1 && families.length <= 2, id);
      for (const family of families) assert.ok(known.includes(family), `${id} ${family}`);
      assert.match(fonts, /^[A-Za-z0-9+:;@=&,.]+$/, id);
    }
  });

  it("同一軸的兩個選項，畫出來的骨架就不一樣（不是換顏色）", () => {
    const skeleton = (html) => (html.match(/<[a-z0-9]+(?: class="[^"]*")?/g) ?? []).map((tag) => tag.replace(/ (?:u|n|l|count)-\d+/g, "")).join("");
    for (const template of TEMPLATE_IDS) {
      const base = defaultLook(template);
      for (const axis of ["hero", "items", "features", "story", "contact", "gallery"]) {
        const seen = new Map();
        for (const id of optionsOf(template, axis)) {
          // 只換這一軸（不管規則，直接畫），其他都一樣。
          const kinds = variants(template, base);
          const content = normalize({ ...kinds.photos, info: kinds.full.info });
          const body = skeleton(siteBodyWith(content, axis, id));
          assert.ok(body.length > 0, `${template} ${axis} ${id}`);
          assert.ok(!seen.has(body), `${template} ${axis}: ${id} 和 ${seen.get(body)} 的骨架一樣`);
          seen.set(body, id);
        }
      }
    }
  });
});

// 只換一軸畫出來（找一個含這個選項的合規樣子）。
function siteBodyWith(content, axis, id) {
  const prefs = Object.fromEntries(AXIS_IDS.map((name) => [name, name === axis ? id : content.look[name]]));
  const settled = settle(content.template, { look: prefs, palette: content.palette });
  if (settled.look[axis] !== id) {
    for (let index = 0; index < 4000; index += 1) {
      const entry = compose(content.template, `骨架${axis}${id}${index}`);
      if (entry.look[axis] === id) return part(siteBody(normalize({ ...content, ...entry }), HOME), axis);
    }
    return "";
  }
  return part(siteBody(normalize({ ...content, ...settled }), HOME), axis);
}
// 頁面裡某一軸的那一區。
function part(body, axis) {
  const start = body.search(new RegExp(`<section class="(?:sec )?${axis}\\b`));
  if (start < 0) return "";
  return body.slice(start, body.indexOf("</section>", start));
}

describe("配色", () => {
  it("每個配色、每一種底：內文對比至少 4.5，大字與按鈕至少 3（WCAG）", () => {
    assert.deepEqual(SURFACES, ["bg", "band", "inv", "accent", "scrim"]);
    for (const [name, palette] of Object.entries(PALETTES)) {
      assert.ok(palette.label && ["light", "dark", "sat"].includes(palette.kind), name);
      for (const id of SURFACES) {
        const s = palette.surfaces[id];
        for (const value of Object.values(s)) assert.match(value, /^#[0-9a-f]{6}$/, `${name} ${id}`);
        const where = `${name} ${id}`;
        // 內文、次要的字、標記的字放在底上。
        assert.ok(contrast(s.ink, s.bg) >= 4.5, `${where} ink ${contrast(s.ink, s.bg)}`);
        assert.ok(contrast(s.muted, s.bg) >= 4.5, `${where} muted ${contrast(s.muted, s.bg)}`);
        assert.ok(contrast(s.mark, s.bg) >= 4.5, `${where} mark ${contrast(s.mark, s.bg)}`);
        // 按鈕上的字。
        assert.ok(contrast(s["on-btn"], s.btn) >= 4.5, `${where} button ${contrast(s["on-btn"], s.btn)}`);
        // 卡片上的字。
        assert.ok(contrast(s["on-card"], s.card) >= 4.5, `${where} card ${contrast(s["on-card"], s.card)}`);
        assert.ok(contrast(s["card-muted"], s.card) >= 4.5, `${where} card muted`);
        assert.ok(contrast(s["card-mark"], s.card) >= 4.5, `${where} card mark`);
        // 大的字（標題）至少 3：用的是同一個字色，所以一定過；這裡明寫出來。
        assert.ok(contrast(s.ink, s.bg) >= 3 && contrast(s["on-card"], s.card) >= 3, where);
      }
      // 網址列與小圖示的顏色。
      assert.ok(contrast(THEME[name].on, THEME[name].brand) >= 3, `${name} theme`);
    }
  });

  it("加樣子以前就有的配色名稱都還在（存著的網站不會突然變色）", () => {
    for (const name of ["washi", "aizome", "matcha", "ember", "wine", "pine", "tomato", "lemon", "mint", "signal", "blueprint", "brick", "sage", "mist", "lilac", "noir", "klein", "vermilion", "midnight", "moss", "bordeaux"]) {
      assert.ok(PALETTE_IDS.includes(name), name);
    }
  });
});

describe("規則", () => {
  it("規則表是宣告式的：每一條有理由、條件與限制，提到的軸與選項都存在", () => {
    const known = (axis, id) => {
      if (axis === "template") return TEMPLATE_IDS.includes(id);
      if (axis === "palette") return PALETTE_IDS.includes(id);
      if (axis === "kind") return ["light", "dark", "sat"].includes(id);
      return Object.hasOwn(AXES, axis) && Object.hasOwn(AXES[axis], id);
    };
    assert.ok(RULES.length >= 10);
    for (const rule of RULES) {
      assert.ok(typeof rule.why === "string" && rule.why.length > 4, JSON.stringify(rule));
      assert.ok(rule.only || rule.never, rule.why);
      for (const group of [rule.when, rule.only ?? {}, rule.never ?? {}]) {
        for (const [axis, ids] of Object.entries(group)) for (const id of ids) assert.ok(known(axis, id), `${rule.why}: ${axis}.${id}`);
      }
    }
  });

  it("每一條規則禁止的組合：valid() 說不行、樣式網址不給、normalize() 會換成合規的（而且換最少）", () => {
    let checked = 0;
    for (const template of TEMPLATE_IDS) {
      for (const rule of RULES) {
        // 從一個合規的樣子出發，硬改成這條規則禁止的樣子。
        for (let index = 0; index < 12; index += 1) {
          const start = compose(template, `${rule.why}${index}`);
          const bad = { look: { ...start.look }, palette: start.palette };
          const put = (axis, id) => {
            if (axis === "template") return id === template;
            if (axis === "kind") {
              const palette = PALETTE_IDS.find((name) => kindOf(name) === id);
              bad.palette = palette;
              return true;
            }
            if (axis === "palette") {
              bad.palette = id;
              return true;
            }
            if (!optionsOf(template, axis).includes(id)) return false;
            bad.look[axis] = id;
            return true;
          };
          if (!Object.entries(rule.when).every(([axis, ids]) => ids.some((id) => put(axis, id)))) continue;
          const [axis, ids] = Object.entries(rule.never ?? {})[0] ?? [];
          if (axis) {
            if (!ids.some((id) => put(axis, id))) continue;
          } else {
            const [limited, allowed] = Object.entries(rule.only)[0];
            const other = optionsOf(template, limited).find((id) => !allowed.includes(id));
            if (!other) continue;
            bad.look[limited] = other;
          }
          const why = problem(template, bad.look, bad.palette);
          if (why === null) continue;
          checked += 1;
          assert.equal(valid(template, bad.look, bad.palette), false);
          assert.equal(typeof why, "string");
          assert.equal(parseKey(lookKey(template, bad.look, bad.palette)), null);
          assert.equal(siteCss(lookKey(template, bad.look, bad.palette)), null);
          const fixed = normalize({ template, name: "店", hero: { headline: ["標題"] }, look: bad.look, palette: bad.palette });
          assert.ok(valid(template, fixed.look, fixed.palette), rule.why);
          assert.deepEqual(normalize(fixed), fixed);
          // 第一個畫面是最先決定的，合規的那一邊會留著。
          assert.ok(distance(fixed, bad) < 0.75, rule.why);
          break;
        }
      }
    }
    assert.ok(checked >= RULES.length, `只驗到 ${checked} 個`);
  });

  it("亂填的樣子：不認得的選項換成預設，型別不對不會出錯，結果一定合規而且再整理一次不變", () => {
    const minimal = { name: "店", hero: { headline: ["標題"] } };
    for (const template of TEMPLATE_IDS) {
      const base = defaultLook(template);
      for (const look of [null, 3, "vertical", [], ["hero"], {}, { hero: "nope" }, { hero: ["full"], type: 3 }, { hero: "constructor", items: "__proto__", type: "toString" }, { hero: "<script>", palette: "x" }, Object.fromEntries(AXIS_IDS.map((axis) => [axis, "HERO"]))]) {
        const content = normalize({ ...minimal, template, look, palette: "nope" });
        assert.ok(valid(template, content.look, content.palette), JSON.stringify(look));
        assert.deepEqual(Object.keys(content.look), AXIS_IDS);
        assert.deepEqual(normalize(content), content);
        assert.deepEqual(normalize(JSON.parse(JSON.stringify(content))), content);
        if (look === null || typeof look !== "object" || Array.isArray(look)) assert.deepEqual({ look: content.look, palette: content.palette }, base);
      }
      // 別的版型才有的選項：換掉。
      const foreign = Object.keys(AXES.hero).find((id) => !optionsOf(template, "hero").includes(id));
      if (foreign) assert.notEqual(normalize({ ...minimal, template, look: { ...base.look, hero: foreign } }).look.hero, foreign);
    }
    assert.ok(!("style" in normalize({ ...minimal, template: "food", style: "night" })));
  });
});

describe("加樣子以前存的內容", () => {
  const minimal = { name: "店", hero: { headline: ["標題"] } };

  it("舊的七種風格各自對應一個合規的樣子；原本的配色都還能用", () => {
    assert.deepEqual(Object.keys(LEGACY).sort(), ["calm", "index", "night", "pop", "ticket", "vertical", "wall"]);
    for (const [style, entry] of Object.entries(LEGACY)) {
      assert.ok(entry.palettes.length >= 2, style);
      for (const palette of entry.palettes) {
        assert.equal(problem(entry.template, entry.look, palette), null, `${style} ${palette}`);
        const content = normalize({ ...minimal, template: entry.template, style, palette });
        assert.deepEqual([content.look, content.palette], [entry.look, palette], `${style} ${palette}`);
        assert.deepEqual(normalize(content), content);
        assert.ok(siteBody(content, HOME).length > 500);
      }
      // 那個風格本來沒有的配色：用它的第一個。
      assert.equal(normalize({ ...minimal, template: entry.template, style, palette: "nope" }).palette, entry.palettes[0]);
    }
    // 七種舊風格換過來以後彼此還是不一樣。
    assert.equal(new Set(Object.values(LEGACY).map((entry) => shapeKey(entry.template, entry.look))).size, 7);
  });

  it("沒有 style 也沒有 look 的更舊內容：用這個版型的預設；風格對不上版型也一樣", async () => {
    for (const template of TEMPLATE_IDS) {
      const base = defaultLook(template);
      assert.ok(valid(template, base.look, base.palette));
      for (const extra of [{}, { style: "nope" }, { style: 3 }, { style: Object.keys(LEGACY).find((id) => LEGACY[id].template !== template) }]) {
        const content = normalize({ ...sample(template), look: undefined, style: undefined, palette: undefined, ...extra });
        assert.deepEqual({ look: content.look, palette: content.palette }, base, JSON.stringify(extra));
      }
      const { look, palette, ...old } = sample(template);
      const page = await sitePage(normalize(old), HOME).text();
      assert.equal(count(page, "<h1"), 1);
      assert.ok(page.includes(`/_z/site-${lookKey(template, base.look, base.palette)}.`));
    }
  });
});

describe("compose()：照客戶的話組一個樣子", () => {
  it("同一段話永遠組出同一個；結果一定合規；版型不認得就當服務", () => {
    for (const template of TEMPLATE_IDS) {
      for (let index = 0; index < 1000; index += 1) {
        const seed = seedOf(template, index);
        const first = compose(template, seed);
        assert.equal(problem(template, first.look, first.palette), null, seed);
        if (index < 50) assert.deepEqual(compose(template, seed), first);
      }
    }
    for (const seed of ["", null, undefined, 3, "🍜", "a".repeat(5000)]) {
      const picked = compose("food", seed);
      assert.ok(valid("food", picked.look, picked.palette));
      assert.deepEqual(compose("food", seed), picked);
    }
    assert.ok(valid("service", compose("nope", "x").look, compose("nope", "x").palette));
  });

  it("一千家店：第一眼（開頭＋品項＋字體＋配色）幾乎不會撞；每個選項都有人用到，沒有哪個獨大", () => {
    const share = { food: 0.5, service: 0.3, portfolio: 0.2 };
    const all = [];
    for (const template of TEMPLATE_IDS) {
      const total = 1000 * share[template];
      const looks = Array.from({ length: total }, (_, index) => compose(template, seedOf(template, index)));
      all.push(...looks.map((entry) => ({ template, ...entry })));
      // 每一軸的分布：能選的每個選項都出現，最少的不低於平均的六分之一，最多的不超過平均的三倍（也不超過一半）。
      for (const axis of [...AXIS_IDS, "palette"]) {
        const options = axis === "palette" ? PALETTE_IDS.filter((id) => !RULES.some((rule) => rule.when.template?.includes(template) && rule.never?.palette?.includes(id))) : optionsOf(template, axis);
        const tally = Object.fromEntries(options.map((id) => [id, 0]));
        for (const entry of looks) tally[axis === "palette" ? entry.palette : entry.look[axis]] += 1;
        const even = total / options.length;
        for (const [id, seen] of Object.entries(tally)) {
          assert.ok(seen >= even / 6, `${template} ${axis}.${id} 只有 ${seen}／${total}（平均 ${even.toFixed(0)}）`);
          assert.ok(seen <= Math.min(even * 3, total * 0.5), `${template} ${axis}.${id} 有 ${seen}／${total}（平均 ${even.toFixed(0)}）`);
        }
      }
    }
    // 整個樣子完全一樣的：一千個裡不該有。
    const whole = new Set(all.map((entry) => lookKey(entry.template, entry.look, entry.palette)));
    assert.ok(whole.size >= 998, `完全一樣的有 ${1000 - whole.size} 個`);
    // 第一眼一樣的（同版型、同開頭、同品項、同字體、同配色）：很少。
    const glance = new Map();
    for (const entry of all) {
      const key = [entry.template, entry.look.hero, entry.look.items, entry.look.type, entry.palette].join(".");
      glance.set(key, (glance.get(key) ?? 0) + 1);
    }
    const collided = all.length - glance.size;
    assert.ok(collided <= 60, `第一眼撞的有 ${collided} 個`);
    assert.ok(Math.max(...glance.values()) <= 3, `同一個第一眼最多 ${Math.max(...glance.values())} 家`);
    // 隨便兩家平均差很多。
    let sum = 0;
    let pairs = 0;
    for (let index = 0; index + 1 < all.length; index += 2) {
      if (all[index].template !== all[index + 1].template) continue;
      sum += distance(all[index], all[index + 1]);
      pairs += 1;
    }
    assert.ok(sum / pairs >= 0.6, `平均距離 ${sum / pairs}`);
  });

  it("客戶的話裡有提示字，就偏向對應的那一群；不是每次都照，所以同一行的店不會全部一樣", () => {
    const tally = (template, words, axis, ids) => {
      let hit = 0;
      for (let index = 0; index < 200; index += 1) {
        const picked = compose(template, `${words} ${index}`);
        if (ids.includes(axis === "kind" ? kindOf(picked.palette) : picked.look[axis])) hit += 1;
      }
      return hit / 200;
    };
    assert.ok(CUES.length >= 5);
    assert.ok(tally("food", "巷口的居酒屋，晚上才開", "kind", ["dark"]) > tally("food", "巷口的小店", "kind", ["dark"]) + 0.2);
    assert.ok(tally("food", "親子早午餐", "kind", ["sat"]) > tally("food", "巷口的小店", "kind", ["sat"]) + 0.2);
    assert.ok(tally("food", "老屋裡的茶館", "type", ["mincho", "kai", "brush", "song"]) > 0.6);
    assert.ok(tally("service", "水電維修，到府服務", "hero", ["sheet", "full", "overlap", "poster"]) > 0.55);
    // 同一行的一百家店：第一個畫面至少有四種。
    assert.ok(new Set(Array.from({ length: 100 }, (_, index) => compose("food", `居酒屋 ${index}`).look.hero)).size >= 4);
    // 沒有照片：不會挑到要靠照片的開頭。
    for (let index = 0; index < 300; index += 1) {
      const picked = compose("food", `沒照片 ${index}`, { photo: false });
      assert.ok(!AXES.hero[picked.look.hero].needs?.photo, picked.look.hero);
    }
  });

  it("distance()：一樣是 0，每一軸都不同是 1，對稱；同一種配色換一個算一半", () => {
    const a = compose("food", "甲");
    assert.equal(distance(a, a), 0);
    const b = compose("food", "乙");
    assert.equal(distance(a, b), distance(b, a));
    assert.ok(distance(a, b) > 0 && distance(a, b) <= 1);
    const [light, other] = PALETTE_IDS.filter((id) => kindOf(id) === "light");
    const dark = PALETTE_IDS.find((id) => kindOf(id) === "dark");
    assert.ok(distance({ look: a.look, palette: light }, { look: a.look, palette: other }) < distance({ look: a.look, palette: light }, { look: a.look, palette: dark }));
    const far = { look: Object.fromEntries(AXIS_IDS.map((axis) => [axis, `不是${a.look[axis]}`])), palette: kindOf(a.palette) === "dark" ? light : dark };
    assert.equal(distance(a, far), 1);
  });

  it("generate()：樣子由客戶的話決定，兩家很像的店拿到不一樣的網站；完成頁說得出是什麼樣子", async () => {
    const one = await generate({}, { prompt: "巷口的咖啡店，賣手沖和甜點" });
    const two = await generate({}, { prompt: "巷尾的咖啡店，賣手沖和甜點" });
    const again = await generate({}, { prompt: "巷口的咖啡店，賣手沖和甜點" });
    assert.deepEqual(one.content, again.content);
    assert.notEqual(lookKey("food", one.content.look, one.content.palette), lookKey("food", two.content.look, two.content.palette));
    for (const { content } of [one, two]) {
      assert.equal(problem(content.template, content.look, content.palette), null);
      assert.deepEqual(normalize(content), content);
    }
    const done = await donePage({ content: one.content, url: `${HOME}/s/x`, simulated: true }).text();
    assert.ok(done.includes(`「${describeLook(one.content.look, one.content.palette)}」`));
  });
});

describe("樣式：一個網站一份，只有它選到的那些", () => {
  it("樣式只有選到的選項的規則；網址帶樣子的代號與內容的雜湊", () => {
    for (const template of TEMPLATE_IDS) {
      for (const entry of batch(template, 12)) {
        const content = normalize({ ...sample(template), ...entry });
        const key = lookKey(template, entry.look, entry.palette);
        const sheet = siteCss(key);
        const path = siteCssPath(content);
        assert.equal(path, `/_z/site-${key}.${sheet.tag}.css`);
        assert.match(path, /^\/_z\/site-[a-z.]+\.[a-z0-9]+\.css$/);
        assert.deepEqual(parseKey(key), { template, look: entry.look, palette: entry.palette });
        const prefix = { hero: ".h-", items: ".i-", features: ".f-", story: ".y-", contact: ".c-", gallery: ".g-" };
        for (const [axis, start] of Object.entries(prefix)) {
          for (const id of Object.keys(AXES[axis])) {
            const used = new RegExp(`\\${start}${id}(?![a-z-])`).test(sheet.css);
            assert.equal(used, id === entry.look[axis], `${key}: ${start}${id}`);
          }
        }
        assert.ok(sheet.css.includes(TYPE_CSS[entry.look.type]) && sheet.css.includes(DETAIL_CSS[entry.look.detail]) && sheet.css.includes(PHOTO_CSS[entry.look.photo]));
        for (const other of Object.keys(TYPE_CSS).filter((id) => id !== entry.look.type)) assert.ok(!sheet.css.includes(TYPE_CSS[other]), other);
        assert.ok(sheet.css.includes(PALETTES[entry.palette].surfaces.bg.bg));
        assert.ok(sheet.css.includes(":where(.site) :is(h1,h2,h3,p,li,dd,dt,a,span){overflow-wrap:anywhere}"));
        // 沒有外部資源、沒有 @import、沒有寫死在別的網域的東西。
        assert.doesNotMatch(sheet.css, /@import|url\(|https?:|expression\(|javascript:/i);
        assert.ok(sheet.css.length < 40000, `${key} ${sheet.css.length}`);
      }
    }
  });

  it("路由：雜湊對得上就可以留很久；對不上（我們改版了）照樣給但只留一下；不合規的代號沒有東西", async () => {
    const env = { BASE_DOMAIN: "sites.test" };
    const get = (path) => worker.fetch(new Request(`${HOME}${path}`), env, { waitUntil() {} });
    const content = normalize({ ...sample("food"), ...compose("food", "路由測試") });
    const path = siteCssPath(content);
    const fresh = await get(path);
    assert.equal(fresh.status, 200);
    assert.match(fresh.headers.get("content-type"), /^text\/css/);
    assert.equal(fresh.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assert.equal(await fresh.text(), siteCssFor(path).css);
    const stale = await get(path.replace(/\.[a-z0-9]+\.css$/, ".zzzz.css"));
    assert.equal(stale.status, 200);
    assert.equal(stale.headers.get("cache-control"), "public, max-age=300");
    assert.equal(await stale.text(), siteCssFor(path).css);
    const key = lookKey("food", content.look, content.palette);
    const banned = lookKey("food", { ...content.look, hero: "vertical", type: "gothic" }, content.palette);
    assert.equal(valid("food", { ...content.look, hero: "vertical", type: "gothic" }, content.palette), false);
    for (const bad of [
      "/_z/site.css",
      "/_z/site-.css",
      "/_z/site-vertical.css",
      "/_z/site-night.css",
      `/_z/site-${key}.css`,
      `/_z/site-${key}.ABC.css`,
      `/_z/site-${key}.abc.css/x`,
      `/_z/site-${key.toUpperCase()}.abc.css`,
      `/_z/site-${key.replace("food", "nope")}.abc.css`,
      `/_z/site-${key.replace("food", "constructor")}.abc.css`,
      `/_z/site-${key}.extra.abc.css`,
      `/_z/site-${banned}.abc.css`,
      `/_z/site-${"a.".repeat(150)}abc.css`,
      "/_z/site-__proto__.abc.css",
    ]) {
      const response = await get(bad);
      assert.equal(response.status, 404, bad);
    }
  });

  it("換了樣子或配色，頁面就連到另一個網址的樣式與字體（不會拿到快取裡舊的）", async () => {
    const before = normalize({ ...sample("food"), ...compose("food", "甲店") });
    const next = alternatives("food", "甲店", 6).find((entry) => entry.look.type !== before.look.type);
    const after = normalize({ ...before, ...next });
    const [old, now] = await Promise.all([sitePage(before, HOME).text(), sitePage(after, HOME).text()]);
    assert.ok(old.includes(`href="${siteCssPath(before)}"`) && now.includes(`href="${siteCssPath(after)}"`));
    assert.notEqual(siteCssPath(before), siteCssPath(after));
    assert.ok(now.includes(`https://fonts.googleapis.com/css2?${AXES.type[after.look.type].fonts}&display=swap`) && !now.includes(AXES.type[before.look.type].fonts));
    const recolour = normalize({ ...before, palette: palettesOf(before).find((id) => id !== before.palette) });
    assert.notEqual(siteCssPath(recolour), siteCssPath(before));
    for (const html of [old, now]) assert.equal(count(html, 'rel="stylesheet"'), 2);
  });
});

describe("每一個樣子 × 每一種內容", () => {
  for (const template of TEMPLATE_IDS) {
    it(`${template}：組出來的一批樣子都畫得出完整的頁面`, async () => {
      const list = batch(template, 24);
      assert.ok(list.length >= 24);
      for (const entry of list) {
        const key = lookKey(template, entry.look, entry.palette);
        for (const [name, input] of Object.entries(variants(template, entry))) {
          const where = `${key} ${name}`;
          const content = normalize(input);
          assert.deepEqual([content.look, content.palette], [entry.look, entry.palette], where);
          assert.deepEqual(normalize(content), content, where);
          const body = siteBody(content, HOME);
          assert.ok(body.startsWith(`<div class="site t-${template} p-${entry.palette} ty-${entry.look.type} ph-${entry.look.photo} d-${entry.look.detail}">`), where);
          // 客戶的網站沒有任何腳本、沒有寫在標籤上的樣式或事件。
          assert.doesNotMatch(body, /<script|<\/script|<style|<iframe|<object|<embed|<base|javascript:/i, where);
          const bare = (body.match(/<[a-zA-Z][^>]*>/g) ?? []).map((tag) => tag.replace(/"[^"]*"/g, '""')).join("\n");
          assert.doesNotMatch(bare, /\sstyle=|\son[a-z]+=|srcset/i, where);

          // 一個主標題；有內容的區塊才出現，每個都有自己的標題，照這個樣子的順序排。
          assert.equal(count(body, "<h1"), 1, where);
          const expected = {
            features: content.features.list.length > 0,
            items: content.items.list.length > 0,
            gallery: content.photos.gallery.length > 0,
            story: content.story.text !== "",
            contact: content.info.length > 0,
          };
          const seen = [...body.matchAll(/<section class="[^"]+" aria-labelledby="([a-z]+)"/g)].map((match) => match[1]);
          assert.deepEqual(seen, AXES.order[entry.look.order].list.filter((id) => expected[id]), where);
          for (const id of seen) assert.match(body, new RegExp(`<h2 id="${id}"[^>]*>[^<]+</h2>`), `${where} ${id}`);
          assert.equal(count(body, "<section"), seen.length + 1, where);
          // 每一區用的是這個樣子選到的排法，底色照節奏。
          const prefix = { items: "i-", features: "f-", story: "y-", contact: "c-", gallery: "g-" };
          for (const id of seen) assert.match(body, new RegExp(`<section class="[^"]*\\b${prefix[id]}${entry.look[id]}\\b[^"]*" aria-labelledby="${id}"`), `${where} ${id}`);
          assert.ok(body.includes(`h-${entry.look.hero}`), where);
          // 選單與按鈕只帶去真的存在的區塊。
          for (const [, id] of body.matchAll(/href="#([a-z]+)"/g)) assert.ok(id === "top" || seen.includes(id), `${where} #${id}`);

          // 沒有空的框：沒有內容的標籤一個都沒有（純裝飾的要標 aria-hidden）。
          const visible = body.replace(/<(span|div|i)\b[^>]*aria-hidden="true"[^>]*>(?:\s*<(span|i)\b[^>]*>\s*<\/\2>)*\s*<\/\1>/g, "");
          assert.doesNotMatch(visible, /<(p|h1|h2|h3|ul|ol|dl|dt|dd|li|div|span|a|figure|figcaption|section|header|footer|nav|blockquote)\b[^>]*>\s*<\/\1>/, where);
          // 照片：有幾張 <img> 就有幾個相框；示意照片一定有標示，而且只在封面與故事。
          assert.equal(count(body, "<figure"), count(body, "<img "), where);
          const stock = [content.photos.hero, content.photos.story].filter((ref) => ref.startsWith("stock:")).length;
          assert.equal(count(body, '<span class="stock-tag">示意圖</span>'), count(body, "/_z/stock/"), where);
          assert.equal(count(body, "示意圖"), count(body, "/_z/stock/"), where);
          assert.ok(count(body, "/_z/stock/") <= stock, where);
          if (template === "portfolio") assert.equal(count(body, "/_z/stock/"), 0, where);
          // 客戶上傳的品項與作品照片一張都不會少。
          const owned = [...content.photos.gallery, ...content.items.list.map((item) => item.photo)].filter((ref) => ref.startsWith("upload:"));
          for (const ref of owned) assert.ok(body.includes(ref.slice(7)), `${where} ${ref}`);

          // 客戶寫的每一項都在頁面上：名稱、標題、品項、特色、資訊。
          const esc = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
          const texts = [content.name, ...content.hero.headline, content.hero.lead, content.hero.eyebrow, ...(content.story.text ? [content.story.title, ...content.story.text.split(/\n+/)] : []), ...(content.info.length ? [content.contact.title, content.contact.text] : []), ...(content.items.list.length ? [content.items.title] : []), ...(content.features.list.length ? [content.features.title] : []), ...content.items.list.flatMap((item) => [item.name, item.text, item.note, ...item.tags]), ...content.features.list.flatMap((row) => [row.title, row.text]), ...content.info.flatMap((row) => [row.label, row.value])];
          for (const text of texts) if (text) assert.ok(body.includes(esc(text)), `${where}: ${text}`);
        }
      }
      // 整頁：只載入這個樣子的字體與樣式。
      const content = normalize(variants(template, list[0]).full);
      const page = await sitePage(content, HOME).text();
      assert.ok(page.includes(siteBody(content, HOME)));
      assert.equal(count(page, 'rel="stylesheet"'), 2);
      assert.ok(page.includes(`href="https://fonts.googleapis.com/css2?${AXES.type[content.look.type].fonts}&display=swap"`));
      assert.ok(page.includes(`<link rel="stylesheet" href="${siteCssPath(content)}">`));
      assert.doesNotMatch(page, /<script|<style/i);
    });
  }
});

describe("修改表單：換一個樣子", () => {
  const view = (content) => ({ slug: "site-abcdefgh", source: content, basis: "1.0", draft: false, fields: toFields(content), errors: {} });
  const submit = (content, change = {}) => parseFields(new URLSearchParams({ ...toFields(content), ...change }), content);
  const start = (template, seed = "表單") => normalize({ ...variants(template, compose(template, seed)).photos });

  it("替每個網站準備六個合規、彼此差很多的樣子；同一個網站每次都是同一批", () => {
    for (const template of TEMPLATE_IDS) {
      for (const seed of ["甲", "乙", "丙", "丁"]) {
        const list = alternatives(template, seed, 6);
        assert.equal(list.length, 6);
        assert.deepEqual(alternatives(template, seed, 6), list);
        for (const entry of list) assert.equal(problem(template, entry.look, entry.palette), null);
        assert.equal(new Set(list.map((entry) => shapeKey(template, entry.look))).size, 6);
        // 第一個畫面至少四種；淺色與深色都有。
        assert.ok(new Set(list.map((entry) => entry.look.hero)).size >= 4, `${template} ${seed}`);
        assert.ok(new Set(list.map((entry) => kindOf(entry.palette))).size >= 2, `${template} ${seed}`);
        for (const [index, a] of list.entries()) for (const b of list.slice(index + 1)) assert.ok(distance(a, b) >= 0.4, `${template} ${seed}`);
      }
    }
  });

  it("表單有「換一個樣子」：現在的加上六個，每個是一張卡片（一句白話），各有自己搭得起來的配色；沒有腳本", async () => {
    for (const template of TEMPLATE_IDS) {
      const content = start(template);
      const choices = lookChoices(content);
      assert.ok(choices.length === 6 || choices.length === 7);
      assert.equal(choices.filter((choice) => choice.now).length, 1);
      const html = await editPage(view(content)).text();
      assert.doesNotMatch(html, /<script|\son[a-z]+=|\sstyle=|javascript:/i);
      assert.ok(html.includes("換一個樣子"));
      assert.deepEqual(
        [...html.matchAll(/name="look" value="([a-z.]+)"[^>]*?( checked)?>/g)].map((match) => [match[1], Boolean(match[2])]),
        choices.map((choice) => [choice.key, choice.now]),
      );
      for (const choice of choices) {
        assert.ok(html.includes(choice.title) && html.includes(choice.sub), choice.key);
        assert.ok(choice.palettes.length >= 2 && choice.palettes.length <= 6 && choice.palettes[0] === choice.palette);
        for (const palette of choice.palettes) assert.ok(valid(template, choice.look, palette), `${choice.key} ${palette}`);
        assert.deepEqual([...html.matchAll(new RegExp(`name="palette\\.${choice.slot}" value="([a-z]+)"`, "g"))].map((match) => match[1]), choice.palettes);
        assert.equal(count(html, `name="palette.${choice.slot}" value="${choice.palette}" checked`), 1);
        for (const palette of choice.palettes) assert.ok(html.includes(PALETTES[palette].label), palette);
      }
    }
  });

  it("原樣送回來一個字都不變（每一批樣子都一樣）", () => {
    for (const template of TEMPLATE_IDS) {
      for (const entry of batch(template, 10)) {
        const content = normalize({ ...variants(template, entry).photos });
        const parsed = submit(content);
        assert.deepEqual(parsed.errors, {});
        assert.deepEqual(normalize(parsed.content), content);
        assert.deepEqual(describeChanges(content, normalize(parsed.content)), []);
      }
    }
  });

  it("換樣子：內容不變，只有樣子與配色換掉；改動清單用白話說；換回來和原本一模一樣", () => {
    for (const template of TEMPLATE_IDS) {
      const before = start(template);
      const choices = lookChoices(before);
      const now = choices.find((choice) => choice.now);
      for (const choice of choices.filter((entry) => !entry.now)) {
        const parsed = submit(before, { look: choice.key });
        assert.deepEqual(parsed.errors, {});
        const after = normalize(parsed.content);
        assert.deepEqual(after, { ...before, look: choice.look, palette: choice.palette });
        const lines = describeChanges(before, after).flatMap((group) => group.lines);
        // 配色也跟著換的時候多一行配色。
        assert.deepEqual(lines.slice(1), before.palette === after.palette ? [] : [`配色從「${PALETTES[before.palette].label}」改成「${PALETTES[after.palette].label}」`]);
        assert.equal(lines[0], `整個網站換一個樣子：從「${describeLook(before.look, before.palette)}」換成「${describeLook(after.look, after.palette)}」。版面、字體和照片的排法都會不一樣，內容不變`);
        // 同時選了那個樣子的另一個配色：照選的。
        const other = choice.palettes[1];
        const chosen = normalize(submit(before, { look: choice.key, [`palette.${choice.slot}`]: other }).content);
        assert.deepEqual([chosen.look, chosen.palette], [choice.look, other]);
        // 換過去以後表單上還找得到原本的樣子，選回去就和一開始一樣。
        const back = normalize(submit(after, { look: now.key, [`palette.${lookChoices(after).find((entry) => entry.key === now.key)?.slot ?? "now"}`]: before.palette }).content);
        if (lookChoices(after).some((entry) => entry.key === now.key)) assert.deepEqual(back, before);
        assert.notEqual(siteCssPath(after), siteCssPath(before));
      }
      // 只換配色。
      const recolour = normalize(submit(before, { [`palette.${now.slot}`]: now.palettes[1] }).content);
      assert.deepEqual(recolour, { ...before, palette: now.palettes[1] });
      assert.equal(describeChanges(before, recolour).flatMap((group) => group.lines).length, 1);
    }
  });

  it("不在清單上的樣子、亂填的配色：不換，原本的留著", () => {
    const content = start("food");
    const foreign = shapeKey("service", compose("service", "別的版型").look);
    const unlisted = shapeKey("food", compose("food", "不在這個網站的清單上").look);
    for (const look of ["", "nope", foreign, unlisted, "<script>", "constructor", "__proto__", "food.full"]) {
      const parsed = normalize(submit(content, { look }).content);
      assert.deepEqual([parsed.look, parsed.palette], [content.look, content.palette], look);
    }
    const now = lookChoices(content).find((choice) => choice.now);
    for (const palette of ["", "nope", "#ff0000", "constructor"]) assert.equal(normalize(submit(content, { [`palette.${now.slot}`]: palette }).content).palette, content.palette, palette);
    // 這個樣子配不起來的配色（規則擋的）：不換。
    const clash = PALETTE_IDS.find((id) => !palettesFor("food", content.look).includes(id));
    if (clash) assert.equal(normalize(submit(content, { [`palette.${now.slot}`]: clash }).content).palette, content.palette);
  });
});
