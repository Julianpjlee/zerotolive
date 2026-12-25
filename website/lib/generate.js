import { MAILGUN_EMAIL, NO_EMAIL } from "./email-source.js";
import { PAYMENT_SOURCE } from "./payment-source.js";
import { TEMPLATE_SOURCE } from "./template-source.js";
import {
  ATTACHED_FILES,
  BASE_COMMANDS,
  PRESETS,
  RANDOM_SECRET,
  SIMPLE_PRESET,
  CAPACITOR_NODE_VERSION,
  NODE_VERSION,
  SITE,
  TEMPLATE_ENV,
  TEMPLATE_STORES,
  TEMPLATE_TOOLS,
  TEXT,
  TOOLS,
  VERCEL_SECRET,
} from "./stack-config.js";

const TOOL_BY_ID = new Map(TOOLS.map((tool) => [tool.id, tool]));

// ── 選取規則 ────────────────────────────────────────────────

const inGroup = (ids, group) => [...ids].some((id) => TOOL_BY_ID.get(id)?.group === group);

// 只留下白名單中的 id，並補上固定項目、處理互斥與依賴。
export function normalize(ids) {
  const wanted = new Set(ids);
  const taken = new Set();
  const result = new Set();
  for (const tool of TOOLS) {
    if (!tool.locked && !wanted.has(tool.id)) continue;
    if (tool.group) {
      if (taken.has(tool.group)) continue;
      taken.add(tool.group);
    }
    result.add(tool.id);
  }
  // 被依賴的工具都排在前面，所以依序檢查一次就夠。
  for (const id of result) {
    const { requires = [], requiresGroup } = TOOL_BY_ID.get(id);
    if (requires.some((required) => !result.has(required)) || (requiresGroup && !inGroup(result, requiresGroup))) {
      result.delete(id);
    }
  }
  return result;
}

export function toggle(selection, id) {
  const tool = TOOL_BY_ID.get(id);
  if (!tool || tool.locked) return selection;
  const next = new Set(selection);
  if (next.has(id)) {
    next.delete(id);
  } else {
    if (tool.group) for (const other of TOOLS) if (other.group === tool.group) next.delete(other.id);
    for (const required of tool.requires ?? []) next.add(required);
    if (tool.requiresGroup && !inGroup(next, tool.requiresGroup)) {
      next.add(TOOLS.find((other) => other.group === tool.requiresGroup).id);
    }
    next.add(id);
  }
  return normalize(next);
}

export function clearGroup(selection, group) {
  return normalize([...selection].filter((id) => TOOL_BY_ID.get(id)?.group !== group));
}

// 使用者改了一個選項而連帶影響其他選項時，用一句話說明。id 是點選的工具；選「不需要」時是該組的第一個工具。
export function changeNotice(before, after, id) {
  const messages = [];
  const groupOf = (toolId) => TOOL_BY_ID.get(toolId).group;
  const clicked = TOOL_BY_ID.get(id);
  const isReplaced = (toolId) => clicked?.group && groupOf(toolId) === clicked.group;
  const label = (ids) => ids.map((toolId) => `${TOOL_BY_ID.get(toolId).category}（${TOOL_BY_ID.get(toolId).name}）`).join("、");

  const removed = [...before].filter((toolId) => toolId !== id && !after.has(toolId) && !isReplaced(toolId));
  const added = [...after].filter((toolId) => toolId !== id && !before.has(toolId));
  if (removed.length > 0) messages.push(`已一併取消${label(removed)}，因為它需要${clicked.category}。`);
  if (added.length > 0) messages.push(`已一併加入${label(added)}，因為${clicked.category}需要它。`);

  if (clicked?.group === "email") {
    const replaced = [...before].filter((toolId) => toolId !== id && groupOf(toolId) === "email");
    if (after.has(id) && replaced.length > 0) messages.push(`已取代${label(replaced)}。`);
    if (!after.has(id)) messages.push("目前沒有寄信服務，需要時請勾選 Resend 或 Mailgun。");
  }
  if (id === "mongodb" && after.has(id) && !hasAuth(after)) {
    messages.push("會員登入目前是「不需要登入」，需要時請重新選擇。");
  }
  return messages.join("");
}

export const presetSelection = (preset) => normalize(preset.tools);

export function matchingPreset(selection) {
  return PRESETS.find((preset) => {
    const tools = presetSelection(preset);
    return tools.size === selection.size && [...tools].every((id) => selection.has(id));
  });
}

export const fitsTemplate = (selection) => TEMPLATE_TOOLS.every((id) => selection.has(id));

const hasAuth = (selection) => selection.has("better-auth") || selection.has("nextauth");
const paymentTool = (selection) => TOOLS.find((tool) => PAYMENT_SOURCE[tool.id] && selection.has(tool.id));
const paymentFiles = (selection) => PAYMENT_SOURCE[paymentTool(selection)?.id];
const hasEmail = (selection) => selection.has("resend") || selection.has("mailgun");

export function notices(selection) {
  const list = [];
  if (selection.has("stripe")) list.push(TEXT.notices.stripeTaiwan);
  if (paymentFiles(selection)) list.push(TEXT.notices.payment);
  if (inGroup(selection, "payment")) list.push(TEXT.notices.commercial);
  if (hasEmail(selection)) {
    list.push(TEXT.notices.domain + (selection.has("better-auth") ? TEXT.notices.domainGoogle : ""));
  }
  if (selection.has("better-auth") && !hasEmail(selection)) list.push(TEXT.notices.noEmail);
  if (selection.has("nextauth")) list.push(TEXT.notices.nextAuth);
  if (selection.has("upstash-redis")) list.push(TEXT.notices.upstash);
  if (selection.has("mongodb") && !hasAuth(selection)) list.push(TEXT.notices.databaseOnly);
  if (selection.has("stitch-skill")) list.push(TEXT.notices.stitch);
  if (selection.has("electron")) list.push(TEXT.notices.electron);
  if (selection.has("capacitor")) list.push(TEXT.notices.capacitor);
  return list;
}

// ── 文字處理 ────────────────────────────────────────────────

// 移除零寬度、雙向控制、私用字元與其他不可見字元，避免範本夾帶看不見的指令；特殊空白改成一般空白。
const INVISIBLE =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u2800\u3164\uE000-\uF8FF\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFF\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{10FFFF}]|\p{Surrogate}/gu;
const SPECIAL_SPACE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;

export const sanitize = (text) => text.replace(INVISIBLE, "").replace(SPECIAL_SPACE, " ");

const bullets = (items) => items.map((item) => `- ${item}`).join("\n");
const numbered = (items) => items.map((item, index) => `${index + 1}. ${item}`).join("\n");
const selectedTools = (selection) => TOOLS.filter((tool) => selection.has(tool.id));
const unique = (items) => [...new Set(items)];

// ── 產出 ────────────────────────────────────────────────────

const templateUrl = () => (SITE.repoUrl ? `${SITE.repoUrl}/tree/${SITE.templateRef}/${SITE.templateDir}` : "");
const usesTemplate = (selection) => Boolean(templateUrl()) && fitsTemplate(selection);
const isExtra = (tool) => !TEMPLATE_TOOLS.includes(tool.id);

// 要附上的檔案，格式為 [路徑, 內容]。使用範本時，只附上範本沒有的付款功能。
export function attachedFiles(selection) {
  const payment = Object.entries(paymentFiles(selection) ?? {});
  if (usesTemplate(selection)) return payment;
  const files = [...ATTACHED_FILES.always];
  if (selection.has("mongodb")) files.push(...ATTACHED_FILES.database);
  if (selection.has("better-auth")) files.push(...ATTACHED_FILES.auth);
  const result = files.map((path) => [path, TEMPLATE_SOURCE[path]]);
  if (selection.has("better-auth") || hasEmail(selection)) result.push(["lib/email.js", emailSource(selection)]);
  return [...result, ...payment];
}

function emailSource(selection) {
  if (selection.has("resend")) return TEMPLATE_SOURCE["lib/email.js"];
  return selection.has("mailgun") ? MAILGUN_EMAIL : NO_EMAIL;
}

export function installCommands(selection) {
  const fromTemplate = usesTemplate(selection);
  const tools = selectedTools(selection).filter((tool) => !fromTemplate || isExtra(tool));
  const packages = unique(tools.flatMap((tool) => tool.packages ?? []));
  const devPackages = unique(tools.flatMap((tool) => tool.devPackages ?? []));

  return [
    fromTemplate ? BASE_COMMANDS.fromTemplate(templateUrl()) : BASE_COMMANDS.fromScratch,
    BASE_COMMANDS.enter,
    ...tools.flatMap((tool) => tool.commands ?? []),
    packages.length > 0 && `npm install ${packages.join(" ")}`,
    devPackages.length > 0 && `npm install --save-dev ${devPackages.join(" ")}`,
  ].filter(Boolean);
}

const toolRules = (tools) =>
  tools
    .filter((tool) => tool.rules)
    .map((tool) => `### ${tool.name}\n\n${bullets(tool.rules)}`)
    .join("\n\n");

// 只寫進與目前選擇有關的原則，沒有資料庫的組合就不會出現資料庫規則。
function principles(selection) {
  const applies = (needs) => (needs === "env" ? selectedTools(selection).some((tool) => tool.env) : selection.has(needs));
  return TEXT.principles
    .filter((item) => typeof item === "string" || applies(item.needs))
    .map((item) => item.text ?? item);
}

export function agentsMd(selection) {
  const tools = selectedTools(selection);
  if (usesTemplate(selection)) {
    const extras = tools.filter(isExtra);
    if (extras.length === 0) return `${TEXT.templateAgents}\n`;
    const list = bullets(extras.map((tool) => `${tool.category}：${tool.name}`));
    return sanitize(`## 加選工具\n\n以下工具已取得使用者同意，可以使用。\n\n${list}\n\n${toolRules(extras)}\n`);
  }
  const sections = [
    "# 專案規範",
    "給 AI 與開發者的規則。使用者的明確要求優先於本文件。",
    `## 技術棧\n\n${bullets(tools.map((tool) => `${tool.category}：${tool.name}`))}`,
    `## 開發原則\n\n${bullets(principles(selection))}`,
  ];
  if (selection.has("mongodb")) {
    const rules = hasAuth(selection) ? TEXT.dataRules : [...TEXT.dataRules, TEXT.dataRulesWithoutAuth];
    sections.push(`## 資料權限（最重要）\n\n${bullets(rules)}`);
  }
  sections.push(
    `## 各工具規則\n\n${toolRules(tools)}`,
    `## 必須停下來問使用者\n\n${bullets(TEXT.stopRules)}`,
  );
  return sanitize(`${sections.join("\n\n")}\n`);
}

export function envExample(selection) {
  const seen = new Set();
  const fromTemplate = usesTemplate(selection);
  const blocks = selectedTools(selection)
    .filter((tool) => tool.env && (!fromTemplate || isExtra(tool)))
    .map((tool) => {
      const lines = tool.env
        .filter(([name]) => !seen.has(name) && seen.add(name))
        .map(([name, note, value = ""]) => `# ${note}\n${name}=${value}`);
      return `# ── ${tool.name} ──\n${lines.join("\n")}`;
    });
  if (blocks.length === 0) return `${fromTemplate ? TEXT.templateEnv : TEXT.noEnv}\n`;
  const intro = "# 複製成 .env.local 後填值。.env.local 不要提交到 Git，也不要把密鑰貼進 AI 對話。\n\n";
  return sanitize(`${fromTemplate ? "" : intro}${blocks.join("\n\n")}\n`);
}

export function deployMd(selection) {
  const tools = selectedTools(selection);
  const isApp = (tool) => tool.category === "跨平台打包";
  const services = tools.filter((tool) => tool.deploy && !isApp(tool));
  const later = services.filter((tool) => tool.deploy.after);
  const hasEnv = tools.some((tool) => tool.env);
  const section = (tool) => [
    tool.deploy.title,
    `官方入口：${tool.deploy.link}\n\n${numbered(tool.deploy.steps)}`,
  ];
  const steps = (items) => numbered(items.filter(Boolean));

  const sections = [
    [
      "準備 GitHub 與 Vercel 帳號",
      `官方入口：https://github.com/signup 、https://vercel.com/signup\n\n${steps([
        "建立 GitHub 帳號，並用它登入 Vercel。",
        "Vercel Hobby 只限個人非商業用途；商業網站請使用 Pro。",
      ])}`,
    ],
    ...services.filter((tool) => !tool.deploy.after).map(section),
    [
      "本機檢查",
      steps([
        hasEnv && "確認 `.env.local` 已填好目前拿得到的變數，而且沒有出現在 `git status`。",
        "執行 `npm run build`，確認沒有錯誤。",
      ]),
    ],
    [
      "第一次部署到 Vercel",
      `官方入口：https://vercel.com/new\n\n${steps([
        "用 `git commit` 提交後，把專案推到自己的 GitHub 私人 Repo。由 AI 執行時，取得同意後使用 `gh repo create 專案名稱 --private --source=. --push`。",
        hasEnv
          ? "在 Vercel 匯入這個 Repo，先不要按 Deploy。由 AI 執行時，取得同意後使用 `npx vercel link` 建立專案（不會部署），再用 `npx vercel git connect` 連結 GitHub。"
          : "在 Vercel 匯入這個 Repo。由 AI 執行時，取得同意後使用 `npx vercel link` 建立專案，再用 `npx vercel git connect` 連結 GitHub。",
        hasEnv &&
          "在 Environment Variables 填入目前拿得到的變數。密鑰類型選 **Secret**，`NEXT_PUBLIC_` 開頭的選 **Config**。密鑰由使用者自己填，不要貼進 AI 對話。",
        hasEnv &&
          "資料庫、登入與金流的變數只勾選 Production。預覽版需要這些功能時，另外建立測試用的資料庫與金鑰，不要和正式環境共用。",
        selection.has("better-auth") &&
          `登入密鑰 \`BETTER_AUTH_SECRET\` 在 Vercel 可以不設定：資料庫由 Vercel 建立，或資料庫密碼是自動產生的長隨機字串時，網站會自動由資料庫密碼推導。網站出現「缺少環境變數 BETTER_AUTH_SECRET」時才需要設定，由 AI 執行時，取得同意後用 \`${VERCEL_SECRET("BETTER_AUTH_SECRET")}\` 直接寫進 Vercel，不要沿用本機的。`,
        selection.has("nextauth") &&
          `登入密鑰請重新產生一組，不要沿用本機的：\`${RANDOM_SECRET}\`。由 AI 執行時，取得同意後用 \`${VERCEL_SECRET("NEXTAUTH_SECRET")}\` 直接寫進 Vercel，密鑰不會顯示在畫面上，使用者不用自己複製貼上。`,
        selection.has("better-auth") && "`BETTER_AUTH_URL` 請留空，系統會自動使用正式網址。",
        selection.has("nextauth") && "不要新增 `NEXTAUTH_URL`，系統會自動使用正式網址；填入空白值會讓建置失敗或登入頁出錯。",
        "按下 Deploy；由 AI 執行時，取得同意後使用 `npx vercel --prod`。第一次部署就是正式環境。之後推送到主要分支會自動部署，推送其他分支，或執行沒有 `--prod` 的 `npx vercel`，只會產生預覽版。",
        "正式網址以 Vercel 專案 Settings 的 Domains 顯示的為準（`npx vercel inspect 部署網址` 的 Aliases 也看得到）。專案名稱已被別人使用時，網址會多一段字尾，不要自己猜。",
      ])}`,
    ],
    ...later.map(section),
    later.length > 0 && [
      "補上變數並重新部署",
      steps([
        "把上面取得的變數加到 Vercel 的 Environment Variables。",
        "在 Deployments 對最新一次部署選 Redeploy，新的變數才會生效。由 AI 執行時使用 `npx vercel --prod`。",
      ]),
    ],
    [
      "上線後確認",
      steps([
        "用無痕視窗開啟網站，確認首頁正常。",
        hasAuth(selection) && "用兩個帳號登入，確認彼此看不到對方的資料。",
        hasEmail(selection) && "確認信件能寄到自己的另一個信箱，並檢查垃圾信匣。",
        selection.has("stripe") && "用測試卡完成一次付款，確認 Webhook 顯示成功。",
        paymentFiles(selection) && "在 `PAYMENT_MODE=test` 時用測試卡完成一次付款，確認付款的帳號看得到付費內容、其他帳號看不到。",
        services.length > 0 && "在各服務後台設定用量或費用警示。",
      ]),
    ],
    ...tools.filter((tool) => tool.deploy && isApp(tool)).map(section),
  ].filter(Boolean);

  const body = sections.map(([title, text], index) => `## ${index + 1}. ${title}\n\n${text}`);
  return sanitize(
    `# 部署清單\n\n免費額度查證日期：${SITE.verifiedAt}。申請前請以官方頁面為準。\n\n${body.join("\n\n")}\n`,
  );
}

// 內容本身含有反引號圍欄時，外層要更長才不會提早結束。
const fence = (language, text) => `\`\`\`\`${language}\n${text.trimEnd()}\n\`\`\`\``;

const LANGUAGES = { js: "js", mjs: "js" };
const extension = (path) => path.split(".").at(-1);

// 附加檔案也會各自發佈成純文字；檔名只留下英數字，避免路徑中的括號造成問題。
export const attachedFileName = (path) =>
  `${path.replace(/[^\w.]+/g, "-").replace(/\.{2,}/g, "")}.txt`;

function attachedSection(selection) {
  const files = attachedFiles(selection);
  if (files.length === 0) return null;
  const base = `${SITE.url}/ai/files/`;
  const published = new Map(aiFiles().map(([name, source]) => [source, name]));
  const link = (path, source) =>
    SITE.url && published.has(sanitize(source)) ? `${base}${published.get(sanitize(source))}\n\n` : "";
  const blocks = files.map(
    ([path, source]) => `### \`${path}\`\n\n${link(path, source)}${fence(LANGUAGES[extension(path)], source)}`,
  );
  return [
    "## 附加檔案",
    TEXT.attachedIntro,
    SITE.url && TEXT.attachedLinks(base),
    ...blocks,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const hasIntegration = (tools) => tools.some((tool) => tool.packages || tool.devPackages);
const paymentStep = (selection) =>
  paymentFiles(selection) && TEXT.agentSteps.payment(paymentTool(selection).formAction.join(" "));

function agentSteps(selection) {
  const { agentSteps: steps } = TEXT;
  const prepare = steps.prepare(selection.has("capacitor") ? CAPACITOR_NODE_VERSION : NODE_VERSION);
  if (usesTemplate(selection)) {
    return [
      prepare,
      steps.install,
      selection.has("stitch-skill") && steps.stitchFiles,
      steps.template,
      steps.templateFiles,
      paymentFiles(selection) && steps.paymentFiles,
      steps.secrets,
      steps.authSecret,
      steps.database,
      selection.has("stitch-skill") && steps.stitch,
      steps.product,
      paymentStep(selection),
      hasIntegration(selectedTools(selection).filter(isExtra)) && steps.integrate,
      steps.verify,
      steps.verifyData,
      steps.verifyAuth,
      steps.deploy,
    ];
  }
  const betterAuth = selection.has("better-auth");
  const scripts = [
    selection.has("mongodb") && '`"test": "node --test tests/*.test.js"`',
    betterAuth && hasEmail(selection) && '`"test:auth": "node --test tests/auth.e2e.js"`',
  ].filter(Boolean);
  return [
    prepare,
    steps.install,
    selection.has("stitch-skill") && steps.stitchFiles,
    steps.base,
    selection.has("shadcn") && steps.font,
    selection.has("daisyui") && steps.daisyui,
    steps.attached,
    betterAuth && !selection.has("shadcn") && steps.authUi,
    betterAuth && !hasEmail(selection) && steps.noEmail,
    selection.has("nextauth") && steps.nextAuth,
    hasAuth(selection) && steps.dashboard,
    scripts.length > 0 && steps.tests(scripts.join("、")),
    !selection.has("mongodb") && steps.plainTests,
    steps.files,
    selectedTools(selection).some((tool) => tool.env) && steps.secrets,
    hasAuth(selection) && steps.authSecret,
    selection.has("mongodb") && steps.database,
    (selection.has("nextauth") || (betterAuth && !hasEmail(selection))) && steps.google,
    selection.has("stitch-skill") && steps.stitch,
    steps.product,
    paymentStep(selection),
    hasIntegration(selectedTools(selection).filter((tool) => tool.tier === "nice")) && steps.integrate,
    steps.verify,
    selection.has("mongodb") && steps.verifyData,
    betterAuth && hasEmail(selection) && steps.verifyAuth,
    steps.deploy,
  ];
}

// 給 AI 工具的完整指示：可直接貼上，也會在建置時產生成固定的純文字檔。
export function agentPrompt(selection) {
  const sections = [
    `# 用 ${SITE.name} 建立網站`,
    TEXT.agentIntro.join("\n\n"),
    `選用工具：${selectedTools(selection).map((tool) => tool.name).join("、")}`,
    notices(selection).length > 0 && `## 先告訴使用者\n\n${bullets(notices(selection))}`,
    `## 執行步驟\n\n${numbered(agentSteps(selection).filter(Boolean))}`,
    `## 遇到以下情況必須停下來問使用者\n\n${bullets(TEXT.stopRules)}`,
    `## 安裝指令\n\n${TEXT.windowsHint}\n\n${fence("bash", installCommands(selection).join("\n"))}`,
    `## AGENTS.md\n\n${fence("markdown", agentsMd(selection))}`,
    `## .env.example\n\n${fence("dotenv", envExample(selection))}`,
    `## 部署清單\n\n${fence("markdown", deployMd(selection))}`,
    attachedSection(selection),
  ];
  return sanitize(`${sections.filter(Boolean).join("\n\n")}\n`);
}

export const AI_PRESETS = [SIMPLE_PRESET, ...PRESETS];

// 每個附加檔案的純文字版。依選擇而不同的檔案，檔名前面加上工具名稱。
export function aiFiles() {
  const variants = { ...PAYMENT_SOURCE, mailgun: { "lib/email.js": MAILGUN_EMAIL }, "no-email": { "lib/email.js": NO_EMAIL } };
  const named = (files, prefix = "") =>
    Object.entries(files).map(([path, source]) => [prefix + attachedFileName(path), sanitize(source)]);
  return [...named(TEMPLATE_SOURCE), ...Object.entries(variants).flatMap(([id, files]) => named(files, `${id}-`))];
}

export function llmsTxt() {
  const link = (preset) => `${SITE.url}/ai/${preset.id}.txt`;
  return sanitize(`# ${SITE.name}

> 協助使用者用免費技術棧建立並部署網站。這裡提供固定的純文字說明，不需要登入，也不收集資料。

## 使用方式

1. 先問使用者想做什麼網站、需要哪些主要頁面，再從下列組合擇一。不需要儲存資料或會員登入時，選「${SIMPLE_PRESET.name}」。
2. 完整讀取對應的說明，依照其中步驟在使用者的電腦上執行。若你的工具會摘要網頁，請改用能取得原文的方式讀取。
3. 需要其他工具組合時，請使用者到首頁勾選，再按「複製給 AI」。

## 組合

${AI_PRESETS.map((preset) => `- [${preset.name}](${link(preset)}): ${preset.description}`).join("\n")}
`);
}

export function officialLinks() {
  const url = templateUrl();
  if (!url) return { template: null, deploy: null };
  // Vercel 的按鈕只認分支：網址放 commit 編號時會自動改用 main（2026-12 實測）。
  // 所以這裡如實寫 main，不假裝固定版本；固定版本只適用於「查看範本程式碼」與給 AI 的安裝指令。
  const main = `${SITE.repoUrl}/tree/main/${SITE.templateDir}`;
  const query = new URLSearchParams({
    "repository-url": main,
    // 目前不需要使用者填任何變數；日後有需要時，才會出現在按鈕的網址上。
    ...(TEMPLATE_ENV.length > 0 && { env: TEMPLATE_ENV.join(",") }),
    stores: JSON.stringify(TEMPLATE_STORES),
  });
  return { template: url, deploy: `https://vercel.com/new/clone?${query}` };
}
