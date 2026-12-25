import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as gen from "../lib/generate.js";
import { PRESETS, SIMPLE_PRESET, SITE, TOOLS } from "../lib/stack-config.js";
import { PAYMENT_SOURCE } from "../lib/payment-source.js";
import { TEMPLATE_SOURCE } from "../lib/template-source.js";

const [mvp, saas, course] = PRESETS.map(gen.presetSelection);
const everything = gen.normalize(TOOLS.map((tool) => tool.id));
const minimal = gen.normalize([]);
const simple = gen.presetSelection(SIMPLE_PRESET);
const mailgun = gen.toggle(mvp, "mailgun");
const googleOnly = gen.toggle(mvp, "resend");
const nextauth = gen.toggle(mvp, "nextauth");
const daisy = gen.toggle(mvp, "daisyui");
const newebpay = gen.toggle(saas, "newebpay");
const stripe = gen.toggle(saas, "stripe");
const selections = { mvp, saas, course, everything, minimal, simple, mailgun, googleOnly, nextauth, daisy, newebpay, stripe };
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
    assert.equal(say(mvp, "ecpay"), "");
    assert.match(say(minimal, "ecpay"), /已一併加入資料庫（.*）、會員登入（Better Auth），因為金流收款需要它/);
    assert.match(say(saas, "mongodb"), /已一併取消.*金流收款（綠界 ECPay）/);
    assert.match(gen.changeNotice(saas, gen.clearGroup(saas, "auth"), "better-auth"), /已一併取消金流收款.*因為它需要會員登入/);
    assert.equal(gen.changeNotice(saas, gen.clearGroup(saas, "payment"), "ecpay"), "");
    assert.equal(say(mvp, "daisyui"), "");
  });
  it("金流只能選一家，綠界與藍新需要會員登入", () => {
    assert.ok(saas.has("ecpay") && course.has("ecpay"));
    assert.ok(newebpay.has("newebpay") && !newebpay.has("ecpay"));
    assert.ok(stripe.has("stripe") && !stripe.has("ecpay"));
    assert.ok(gen.toggle(minimal, "newebpay").has("better-auth"));
    assert.ok(gen.toggle(nextauth, "ecpay").has("nextauth"));
    assert.ok(!gen.clearGroup(saas, "auth").has("ecpay"));
    assert.ok(gen.clearGroup(stripe, "auth").has("stripe"));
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
    assert.match(gen.envExample(stripe), /STRIPE_SECRET_KEY=/);
    assert.match(gen.envExample(saas), /^PAYMENT_MODE=test$/m);
    assert.match(gen.envExample(newebpay), /^NEWEBPAY_HASH_KEY=$/m);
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
    for (const selection of [mvp, mailgun, googleOnly, nextauth, saas, newebpay]) {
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
    const published = new Map(gen.aiFiles().map(([name, source]) => [source, name]));
    const original = SITE.url;
    try {
      SITE.url = "https://example.com";
      for (const selection of Object.values(selections)) {
        const prompt = gen.agentPrompt(selection);
        for (const [path, source] of gen.attachedFiles(selection)) {
          assert.ok(published.has(source), `${path} 沒有發佈，或內容被改動`);
          assert.ok(prompt.includes(`### \`${path}\`\n\nhttps://example.com/ai/files/${published.get(source)}\n`), path);
        }
      }
    } finally {
      SITE.url = original;
    }
  });
  it("需要正式網址的服務排在第一次部署之後", () => {
    const text = gen.deployMd(everything);
    const deploy = text.indexOf("第一次部署到 Vercel");
    assert.ok(gen.deployMd(stripe).indexOf("設定 Stripe 收款") > gen.deployMd(stripe).indexOf("第一次部署到 Vercel"));
    for (const title of ["設定綠界收款", "建立 Vercel Blob", "設定 Mux 影片"]) assert.ok(text.indexOf(title) > deploy, title);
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
  it("綠界與藍新附上各自的付款程式碼與付款頁網域", () => {
    for (const [selection, id, host] of [[saas, "ecpay", "payment.ecpay.com.tw"], [newebpay, "newebpay", "core.newebpay.com"]]) {
      const prompt = gen.agentPrompt(selection);
      for (const source of Object.values(PAYMENT_SOURCE[id])) assert.ok(prompt.includes(source.trimEnd()));
      assert.match(prompt, new RegExp(`form-action 'self'.* 後面加上 \`https://${host} `));
      assert.match(prompt, /自動扣款（定期定額）需要另外向金流公司申請/);
      assert.ok(prompt.indexOf("做出使用者要的頁面與功能") < prompt.indexOf("接好付款功能"));
    }
    assert.deepEqual(Object.keys(PAYMENT_SOURCE.ecpay), Object.keys(PAYMENT_SOURCE.newebpay));
    for (const selection of [mvp, stripe]) assert.doesNotMatch(gen.agentPrompt(selection), /PayButton|PAYMENT_MODE/);
  });
  it("AI 說明檔連到每個組合", () => {
    for (const preset of gen.AI_PRESETS) assert.ok(gen.llmsTxt().includes(`/ai/${preset.id}.txt`));
  });
});

describe("實測後補上的說明", () => {
  const pick = (...ids) => gen.normalize([...gen.presetSelection(SIMPLE_PRESET), ...ids]);
  it("Electron 限制打包內容，並在打包後檢查", () => {
    const text = gen.agentPrompt(pick("electron"));
    assert.match(text, /"files": \["electron\/\*\*\/\*", "package\.json", "!node_modules\/\*\*"\]/);
    assert.match(text, /npx asar list/);
    assert.match(text, /\/dist-electron\//);
  });
  it("Capacitor 檢查 Node.js 24，其他組合維持原本的版本", () => {
    assert.match(gen.agentPrompt(pick("capacitor")), /檢查 Node\.js 為 24 以上/);
    assert.match(gen.agentPrompt(pick()), /檢查 Node\.js 為 22\.12 以上/);
  });
  it("沒有資料庫的組合說明測試怎麼寫，有資料庫的沿用內建測試", () => {
    assert.match(gen.agentPrompt(pick()), /node --test tests\/\*\.test\.js/);
    assert.doesNotMatch(gen.agentPrompt(pick("mongodb")), /這個組合沒有內建測試/);
  });
  it("沒有資料庫的組合不會出現資料庫規則", () => {
    assert.doesNotMatch(gen.agentsMd(pick()), /資料庫/);
    assert.match(gen.agentsMd(pick("mongodb")), /使用自己的帳號、資料庫與密鑰[^]*連線只能在第一次使用時建立/);
    assert.match(gen.agentsMd(pick("stripe")), /使用自己的帳號、資料庫與密鑰/);
    assert.match(gen.agentsMd(pick("resend")), /連線只能在第一次使用時建立/);
  });
  it("付費內容的規則不互相矛盾", () => {
    const text = gen.agentsMd(pick("mongodb", "better-auth", "ecpay"));
    assert.doesNotMatch(text, /在權限層新增具名方法，先確認購買紀錄/);
    assert.match(text, /不得匯入 `lib\/orders\.js`/);
  });
  it("選用服務補上缺少的變數與設定", () => {
    assert.match(gen.envExample(pick("mux")), /MUX_SIGNING_KEY=\n[^]*MUX_PRIVATE_KEY=/);
    assert.match(gen.envExample(pick("upstash-qstash")), /QSTASH_URL=https:\/\/qstash\.upstash\.io\n/);
    assert.match(gen.agentsMd(pick("cloudfront")), /signableHeaders/);
    assert.match(gen.deployMd(pick("cloudfront")), /CORS/);
    for (const id of ["clarity", "posthog", "crisp", "google-analytics"]) {
      assert.match(gen.agentsMd(pick(id)), /只在正式環境載入，並依當地法規取得訪客同意/, id);
    }
    assert.match(gen.deployMd(pick()), /gh repo create[^]*npx vercel link[^]*npx vercel --prod[^]*Domains/);
    // 有環境變數時，先建立專案、填好變數，再部署。
    assert.match(gen.deployMd(pick("resend")), /npx vercel link[^]*Environment Variables[^]*npx vercel --prod/);
    // 資料庫可以交給 Vercel 建立；密鑰由指令直接寫進 Vercel，不經過畫面。
    assert.match(gen.deployMd(mvp), /npx vercel integration add mongodbatlas --no-env-pull[^]*<db_password>[^]*\| npx vercel env add BETTER_AUTH_SECRET --environment production/);
    assert.match(gen.deployMd(nextauth), /\| npx vercel env add NEXTAUTH_SECRET --environment production/);
    assert.doesNotMatch(gen.deployMd(simple), /vercel env add|integration add/);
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
      assert.ok(gen.installCommands(mvp)[0].includes(` --example https://github.com/example/site/tree/${SITE.templateRef}/template `));
      // Vercel 的按鈕只認分支，網址必須如實指向 main，不能放 commit 編號。
      const links = gen.officialLinks();
      assert.equal(new URL(links.deploy).searchParams.get("repository-url"), "https://github.com/example/site/tree/main/template");
      assert.ok(links.template.includes(`/tree/${SITE.templateRef}/`));
      // 按鈕不要求填任何值：資料庫交給 Vercel 建立，登入密鑰由範本自動推導。
      const query = new URL(links.deploy).searchParams;
      assert.deepEqual([...query.keys()], ["repository-url", "stores"]);
      assert.ok("lib/auth-secret.js" in TEMPLATE_SOURCE);
      assert.deepEqual(JSON.parse(query.get("stores")), [
        { type: "integration", integrationSlug: "mongodbatlas", productSlug: "atlas", protocol: "storage" },
      ]);
      // 範本固定在 commit 編號或版本標籤，不直接跟著分支變動。
      assert.match(SITE.templateRef, /^([0-9a-f]{40}|v\d+\.\d+\.\d+)$/);
      assert.equal(gen.installCommands(mvp).length, 2);
      assert.match(gen.installCommands(stripe).at(-1), /^npm install stripe@/);
      assert.match(gen.installCommands(gen.toggle(mvp, "daisyui"))[0], /--tailwind/);
      assert.doesNotMatch(gen.agentPrompt(mvp), /export function guard\(|## 附加檔案/);
      assert.match(gen.agentPrompt(daisy), /export function guard\(/);
      // 使用範本時只附上加選工具，不重複也不覆蓋範本原有的內容。
      assert.doesNotMatch(gen.envExample(saas), /MONGODB_URI|BETTER_AUTH/);
      assert.match(gen.envExample(saas), /ECPAY_MERCHANT_ID=/);
      // 範本沒有付款功能，所以要另外附上，但不重複附上範本已有的檔案。
      assert.deepEqual(gen.attachedFiles(saas).map(([path]) => path), Object.keys(PAYMENT_SOURCE.ecpay));
      assert.match(gen.agentPrompt(saas), /依「附加檔案」建立付款功能的檔案/);
      assert.match(gen.agentsMd(saas), /^## 加選工具/);
      assert.doesNotMatch(gen.agentsMd(saas), /資料權限|### Better Auth/);
      assert.match(gen.agentsMd(mvp), /不需要另外加入/);
    } finally {
      SITE.repoUrl = original;
    }
  });
});
