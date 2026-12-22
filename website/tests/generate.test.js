import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as gen from "../lib/generate.js";
import { PRESETS, SIMPLE_PRESET, SITE, TOOLS } from "../lib/stack-config.js";
import { TEMPLATE_SOURCE } from "../lib/template-source.js";

const [mvp, saas, course] = PRESETS.map(gen.presetSelection);
const everything = gen.normalize(TOOLS.map((tool) => tool.id));
const minimal = gen.normalize([]);
const simple = gen.presetSelection(SIMPLE_PRESET);
const mailgun = gen.toggle(mvp, "mailgun");
const googleOnly = gen.toggle(mvp, "resend");
const nextauth = gen.toggle(mvp, "nextauth");
const daisy = gen.toggle(mvp, "daisyui");
const selections = { mvp, saas, course, everything, minimal, simple, mailgun, googleOnly, nextauth, daisy };
const outputs = (selection) => [
  gen.agentsMd(selection),
  gen.envExample(selection),
  gen.deployMd(selection),
  gen.agentPrompt(selection),
  gen.installCommands(selection).join("\n"),
];

describe("選取規則", () => {
  it("固定項目不能取消", () => {
    assert.ok(gen.toggle(mvp, "nextjs").has("nextjs"));
    assert.deepEqual([...minimal], ["nextjs", "tailwind", "vercel"]);
  });
  it("同組互斥", () => {
    assert.ok(daisy.has("daisyui") && !daisy.has("shadcn"));
    assert.ok(mailgun.has("mailgun") && !mailgun.has("resend"));
  });
  it("取消資料庫會一併取消登入，選登入會補上資料庫", () => {
    const noDb = gen.toggle(mvp, "mongodb");
    assert.ok(!noDb.has("mongodb") && !noDb.has("better-auth"));
    assert.ok(gen.toggle(noDb, "better-auth").has("mongodb"));
  });
  it("連帶影響其他選項時會說明", () => {
    const say = (selection, id) => gen.changeNotice(selection, gen.toggle(selection, id), id);
    const noDb = gen.toggle(mvp, "mongodb");
    assert.match(say(mvp, "mongodb"), /已一併取消會員登入（Better Auth）/);
    assert.match(say(noDb, "mongodb"), /不需要登入/);
    assert.match(say(noDb, "better-auth"), /已一併加入資料庫/);
    assert.match(say(mvp, "mailgun"), /已取代交易信（Resend）/);
    assert.match(say(mailgun, "mailgun"), /目前沒有寄信服務/);
    assert.equal(say(mvp, "stripe"), "");
    assert.equal(say(mvp, "daisyui"), "");
  });
  it("忽略白名單以外的 id", () => {
    assert.ok(!gen.normalize(["; rm -rf /", "__proto__"]).has("__proto__"));
    assert.equal(gen.toggle(mvp, "evil"), mvp);
  });
  it("可辨識快速模板", () => {
    assert.equal(gen.matchingPreset(saas).id, "saas");
    assert.equal(gen.matchingPreset(gen.toggle(saas, "crisp")), undefined);
  });
});

describe("產出內容", () => {
  // 這一組檢查從零建立的指示；SITE.repoUrl 上線填入後也要能通過。
  const original = SITE.repoUrl;
  before(() => {
    SITE.repoUrl = "";
  });
  after(() => {
    SITE.repoUrl = original;
  });

  it("套件都鎖定主版本，而且只來自白名單", () => {
    const allowed = new Set(TOOLS.flatMap((tool) => [...(tool.packages ?? []), ...(tool.devPackages ?? [])]));
    for (const name of allowed) assert.match(name, /^(@[a-z0-9-]+\/)?[a-z0-9.-]+@\d+$/);
    for (const selection of Object.values(selections)) {
      for (const line of gen.installCommands(selection).filter((command) => command.startsWith("npm install"))) {
        for (const word of line.split(" ").slice(2)) assert.ok(word === "--save-dev" || allowed.has(word), word);
      }
    }
  });
  it("沒有管線執行腳本、連結符號或不可見字元", () => {
    for (const selection of Object.values(selections)) {
      for (const command of gen.installCommands(selection)) assert.doesNotMatch(command, /[|;&`$<>\n]|curl|wget/);
      for (const text of outputs(selection)) assert.equal(text, gen.sanitize(text));
    }
    assert.equal(gen.sanitize("a\u200Bb\u202Ec\u{E0041}\uFEFFd\n"), "abcd\n");
    assert.equal(gen.sanitize("a\u00A0b\u3000c\uE000d\u{F0000}e\u2800f\uD800"), "a b cdef");
    assert.equal(gen.sanitize("中文、「引號」😀"), "中文、「引號」😀");
  });
  it(".env.example 只列已選工具，而且不重複", () => {
    assert.doesNotMatch(gen.envExample(mvp), /STRIPE|MUX/);
    assert.match(gen.envExample(saas), /STRIPE_SECRET_KEY=/);
    const names = gen.envExample(everything).match(/^[A-Z0-9_]+(?==)/gm);
    assert.equal(names.length, new Set(names).size);
    assert.doesNotMatch(gen.envExample(minimal), /=/);
  });
  it("依選擇附上範本檔案，內容逐字相同", () => {
    const paths = (selection) => gen.attachedFiles(selection).map(([path]) => path);
    assert.deepEqual(paths(simple), ["next.config.mjs"]);
    assert.ok(paths(nextauth).includes("lib/db/guard.js") && !paths(nextauth).includes("lib/auth.js"));
    for (const selection of [mvp, saas, course, daisy, googleOnly, mailgun]) {
      const prompt = gen.agentPrompt(selection);
      for (const path of ["lib/auth.js", "lib/db/guard.js", "tests/guard.test.js", "next.config.mjs"]) {
        assert.ok(prompt.includes(TEMPLATE_SOURCE[path].trimEnd()), path);
      }
    }
    for (const [path, source] of gen.attachedFiles(mvp)) assert.equal(source, TEMPLATE_SOURCE[path]);
    assert.match(new Map(gen.attachedFiles(mailgun)).get("lib/email.js"), /mailgun\.js/);
    assert.match(new Map(gen.attachedFiles(googleOnly)).get("lib/email.js"), /isEmailEnabled = \(\) => false/);
    assert.doesNotMatch(gen.agentPrompt(minimal), /guard\.js/);
  });
  it("附加檔案引用的套件都在安裝清單內", () => {
    const builtIn = /^(node:|next(\/|$)|react(\/|$)|@\/|\.)/;
    for (const selection of [mvp, mailgun, googleOnly, nextauth]) {
      const commands = gen.installCommands(selection).join(" ");
      for (const [path, source] of gen.attachedFiles(selection)) {
        for (const [, name] of source.matchAll(/^import .*?from "([^"]+)"|^import "([^"]+)"/gm)) {
          if (!name || builtIn.test(name)) continue;
          const root = name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/");
          assert.ok(commands.includes(` ${root}@`), `${path} 引用了 ${root}`);
        }
      }
    }
  });
  it("附加檔案的公開檔名不重複，而且只含安全字元", () => {
    const names = gen.aiFiles().map(([name]) => name);
    assert.equal(new Set(names).size, names.length);
    for (const name of names) assert.match(name, /^[\w.-]+\.txt$/);
    for (const [name, source] of gen.aiFiles()) {
      assert.ok(Object.values(TEMPLATE_SOURCE).includes(source), `${name} 的內容被改動`);
    }
  });
  it("需要正式網址的服務排在第一次部署之後", () => {
    const text = gen.deployMd(everything);
    const deploy = text.indexOf("第一次部署到 Vercel");
    for (const title of ["設定 Stripe 收款", "建立 Vercel Blob", "設定 Mux 影片"]) assert.ok(text.indexOf(title) > deploy, title);
    assert.ok(text.indexOf("建立 MongoDB Atlas") < deploy);
    assert.doesNotMatch(gen.deployMd(simple), /Environment Variables|\.env\.local|localhost/);
  });
  it("登入後的頁面、資料庫與 Google 設定都有步驟", () => {
    for (const selection of [mvp, mailgun, googleOnly, nextauth, daisy]) {
      assert.match(gen.agentPrompt(selection), /建立登入後的頁面 `app\/dashboard\/page\.js`/);
      assert.match(gen.agentPrompt(selection), /填好 `\.env\.local` 的 `MONGODB_URI`/);
    }
    for (const selection of [googleOnly, nextauth]) assert.match(gen.agentPrompt(selection), /只能用 Google 登入。測試登入前/);
    assert.doesNotMatch(gen.agentPrompt(mvp), /只能用 Google 登入。測試登入前/);
    assert.doesNotMatch(gen.agentPrompt(simple), /dashboard|MONGODB_URI/);
    assert.match(gen.envExample(nextauth), /^NEXTAUTH_URL=http:\/\/localhost:3000$/m);
    const step = gen.agentPrompt(daisy);
    assert.ok(step.indexOf("設定 daisyUI") < step.indexOf("檔案需要調整"));
  });
  it("Stitch Skill 預設不勾選，固定版本，而且金鑰不進專案", () => {
    for (const preset of gen.AI_PRESETS) assert.ok(!preset.tools.includes("stitch-skill"));
    const selection = gen.toggle(mvp, "stitch-skill");
    const command = gen.installCommands(selection).find((line) => line.startsWith("npx skills@"));
    assert.match(command, /^npx skills@1 add google-labs-code\/stitch-skills@[0-9a-f]{40} /);
    assert.deepEqual(command.match(/stitch::[\w-]+/g), ["stitch::generate-design", "stitch::manage-design-system"]);
    assert.doesNotMatch(gen.envExample(selection), /STITCH/i);
    const prompt = gen.agentPrompt(selection);
    assert.ok(prompt.indexOf("是否已在 AI 工具連接 Stitch") < prompt.indexOf("做出使用者要的頁面與功能"));
    assert.match(prompt, /## 先告訴使用者[\s\S]*Stitch Skill 由 Google Labs 提供/);
    assert.doesNotMatch(gen.agentPrompt(mvp), /stitch/i);
  });
  it("AI 說明檔連到每個組合", () => {
    for (const preset of gen.AI_PRESETS) assert.ok(gen.llmsTxt().includes(`/ai/${preset.id}.txt`));
  });
});

describe("範本網址", () => {
  it("留空時停用官方按鈕，填入後改用範本", () => {
    const original = SITE.repoUrl;
    try {
      SITE.repoUrl = "";
      assert.deepEqual(gen.officialLinks(), { template: null, deploy: null });
      assert.match(gen.installCommands(mvp)[0], /--tailwind/);

      SITE.repoUrl = "https://github.com/example/site";
      assert.match(gen.installCommands(mvp)[0], /--example https:\/\/github\.com\/example\/site\/tree\/main\/template /);
      assert.equal(gen.installCommands(mvp).length, 2);
      assert.match(gen.installCommands(saas).at(-1), /^npm install stripe@/);
      assert.match(gen.installCommands(gen.toggle(mvp, "daisyui"))[0], /--tailwind/);
      assert.doesNotMatch(gen.agentPrompt(mvp), /export function guard\(|## 附加檔案/);
      assert.match(gen.agentPrompt(daisy), /export function guard\(/);
      // 使用範本時只附上加選工具，不重複也不覆蓋範本原有的內容。
      assert.doesNotMatch(gen.envExample(saas), /MONGODB_URI|BETTER_AUTH/);
      assert.match(gen.envExample(saas), /STRIPE_SECRET_KEY=/);
      assert.match(gen.agentsMd(saas), /^## 加選工具/);
      assert.doesNotMatch(gen.agentsMd(saas), /資料權限|### Better Auth/);
      assert.match(gen.agentsMd(mvp), /不需要另外加入/);
    } finally {
      SITE.repoUrl = original;
    }
  });
});
