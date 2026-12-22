import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as gen from "../lib/generate.js";
import { readFileSync } from "node:fs";
import { CONNECT_SOURCE, GUARD_SOURCE } from "../lib/guard-source.js";
import { PRESETS, SITE, TOOLS } from "../lib/stack-config.js";

const [mvp, saas, course] = PRESETS.map(gen.presetSelection);
const everything = gen.normalize(TOOLS.map((tool) => tool.id));
const minimal = gen.normalize([]);
const selections = { mvp, saas, course, everything, minimal };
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
    const daisy = gen.toggle(mvp, "daisyui");
    assert.ok(daisy.has("daisyui") && !daisy.has("shadcn"));
    const mailgun = gen.toggle(mvp, "mailgun");
    assert.ok(mailgun.has("mailgun") && !mailgun.has("resend"));
  });
  it("取消資料庫會一併取消登入，選登入會補上資料庫", () => {
    const noDb = gen.toggle(mvp, "mongodb");
    assert.ok(!noDb.has("mongodb") && !noDb.has("better-auth"));
    assert.ok(gen.toggle(noDb, "better-auth").has("mongodb"));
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
  });
  it(".env.example 只列已選工具，而且不重複", () => {
    assert.doesNotMatch(gen.envExample(mvp), /STRIPE|MUX/);
    assert.match(gen.envExample(saas), /STRIPE_SECRET_KEY=/);
    const names = gen.envExample(everything).match(/^[A-Z0-9_]+(?==)/gm);
    assert.equal(names.length, new Set(names).size);
    assert.doesNotMatch(gen.envExample(minimal), /=/);
  });
  it("選資料庫時才附上權限層", () => {
    assert.match(gen.agentPrompt(mvp), /export function guard\(/);
    assert.doesNotMatch(gen.agentPrompt(minimal), /export function guard\(|guard\.js/);
  });
  it("AI 說明檔連到每個快速模板", () => {
    for (const preset of PRESETS) assert.ok(gen.llmsTxt().includes(`/ai/${preset.id}.txt`));
  });
});

it("附給 AI 的權限層與範本一致", () => {
  assert.equal(CONNECT_SOURCE, readFileSync("template/lib/db/connect.js", "utf8"));
  assert.equal(GUARD_SOURCE, readFileSync("template/lib/db/guard.js", "utf8"));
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
      assert.doesNotMatch(gen.agentPrompt(mvp), /export function guard\(/);
    } finally {
      SITE.repoUrl = original;
    }
  });
});
