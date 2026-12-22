import { CONNECT_SOURCE, GUARD_SOURCE } from "./guard-source.js";
import {
  BASE_COMMANDS,
  PRESETS,
  SITE,
  TEMPLATE_ENV,
  TEMPLATE_TOOLS,
  TEXT,
  TOOLS,
} from "./stack-config.js";

const TOOL_BY_ID = new Map(TOOLS.map((tool) => [tool.id, tool]));

// ── 選取規則 ────────────────────────────────────────────────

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
  for (const id of result) {
    if (TOOL_BY_ID.get(id).requires?.some((required) => !result.has(required))) result.delete(id);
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
    next.add(id);
  }
  return normalize(next);
}

export function clearGroup(selection, group) {
  return normalize([...selection].filter((id) => TOOL_BY_ID.get(id)?.group !== group));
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
const hasEmail = (selection) => selection.has("resend") || selection.has("mailgun");

export function notices(selection) {
  const list = [];
  if (selection.has("stripe")) list.push(TEXT.notices.commercial);
  if (hasAuth(selection) && !hasEmail(selection)) list.push(TEXT.notices.noEmail);
  if (selection.has("nextauth")) list.push(TEXT.notices.nextAuth);
  if (selection.has("capacitor")) list.push(TEXT.notices.capacitor);
  return list;
}

// ── 文字處理 ────────────────────────────────────────────────

// 移除零寬度、雙向控制與其他不可見字元，避免範本夾帶看不見的指令。
const INVISIBLE =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFB\u{E0000}-\u{E0FFF}]/gu;

export const sanitize = (text) => text.replace(INVISIBLE, "");

const bullets = (items) => items.map((item) => `- ${item}`).join("\n");
const numbered = (items) => items.map((item, index) => `${index + 1}. ${item}`).join("\n");
const selectedTools = (selection) => TOOLS.filter((tool) => selection.has(tool.id));
const unique = (items) => [...new Set(items)];

// ── 產出 ────────────────────────────────────────────────────

const templateUrl = () => (SITE.repoUrl ? `${SITE.repoUrl}/tree/main/${SITE.templateDir}` : "");
const usesTemplate = (selection) => Boolean(templateUrl()) && fitsTemplate(selection);

export function installCommands(selection) {
  const fromTemplate = usesTemplate(selection);
  const tools = selectedTools(selection).filter(
    (tool) => !fromTemplate || !TEMPLATE_TOOLS.includes(tool.id),
  );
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

export function agentsMd(selection) {
  const tools = selectedTools(selection);
  const sections = [
    "# 專案規範",
    "給 AI 與開發者的規則。使用者的明確要求優先於本文件。",
    `## 技術棧\n\n${bullets(tools.map((tool) => `${tool.category}：${tool.name}`))}`,
    `## 開發原則\n\n${bullets(TEXT.principles)}`,
  ];
  if (selection.has("mongodb")) {
    const rules = hasAuth(selection) ? TEXT.dataRules : [...TEXT.dataRules, TEXT.dataRulesWithoutAuth];
    sections.push(`## 資料權限（最重要）\n\n${bullets(rules)}`);
  }
  const toolRules = tools.filter((tool) => tool.rules);
  sections.push(
    `## 各工具規則\n\n${toolRules.map((tool) => `### ${tool.name}\n\n${bullets(tool.rules)}`).join("\n\n")}`,
    `## 必須停下來問使用者\n\n${bullets(TEXT.stopRules)}`,
  );
  return sanitize(`${sections.join("\n\n")}\n`);
}

export function envExample(selection) {
  const seen = new Set();
  const blocks = selectedTools(selection)
    .filter((tool) => tool.env)
    .map((tool) => {
      const lines = tool.env
        .filter(([name]) => !seen.has(name) && seen.add(name))
        .map(([name, note]) => `# ${note}\n${name}=`);
      return `# ── ${tool.name} ──\n${lines.join("\n")}`;
    });
  const intro = "# 複製成 .env.local 後填值。不要提交到 Git，也不要貼進 AI 對話。";
  return sanitize(
    blocks.length > 0 ? `${intro}\n\n${blocks.join("\n\n")}\n` : "# 目前選擇的工具不需要環境變數。\n",
  );
}

export function deployMd(selection) {
  const tools = selectedTools(selection);
  const services = tools.filter((tool) => tool.deploy);
  const isApp = (tool) => tool.category === "跨平台打包";
  const section = (tool) =>
    [tool.deploy.title, `官方入口：${tool.deploy.link}\n\n${numbered(tool.deploy.steps)}`];

  const sections = [
    [
      "準備 GitHub 與 Vercel 帳號",
      `官方入口：https://github.com/signup 、https://vercel.com/signup\n\n${numbered([
        "建立 GitHub 帳號，並用它登入 Vercel。",
        "Vercel Hobby 只限個人非商業用途；商業網站請使用 Pro。",
      ])}`,
    ],
    ...services.filter((tool) => !isApp(tool)).map(section),
    [
      "本機檢查",
      numbered([
        "確認 `.env.local` 已填好，而且沒有被加入 Git。",
        "執行 `npm run build`，確認沒有錯誤。",
      ]),
    ],
    [
      "部署到 Vercel",
      `官方入口：https://vercel.com/new\n\n${numbered([
        "把專案推到自己的 GitHub 私人 Repo。",
        "在 Vercel 匯入這個 Repo。",
        "在 Environment Variables 填入 `.env.example` 列出的變數；密鑰類請標記為 Sensitive。",
        "按下 Deploy。第一次部署就是正式環境，之後推送其他分支才會產生預覽版。",
        "把填有 `localhost` 的網址變數改成正式網址，再重新部署。",
      ])}`,
    ],
    [
      "上線後確認",
      numbered(
        [
          "用無痕視窗開啟網站，確認首頁正常。",
          hasAuth(selection) && "註冊兩個帳號，確認彼此看不到對方的資料。",
          hasEmail(selection) && "確認信件能寄到自己以外的信箱，並檢查垃圾信匣。",
          selection.has("stripe") && "用測試卡完成一次付款，確認 Webhook 顯示成功。",
          "在各服務後台設定用量或費用警示。",
        ].filter(Boolean),
      ),
    ],
    ...services.filter(isApp).map(section),
  ];

  const body = sections.map(([title, text], index) => `## ${index + 1}. ${title}\n\n${text}`);
  return sanitize(
    `# 部署清單\n\n免費額度查證日期：${SITE.verifiedAt}。申請前請以官方頁面為準。\n\n${body.join("\n\n")}\n`,
  );
}

const fence = (language, text) => `\`\`\`\`${language}\n${text.trimEnd()}\n\`\`\`\``;

// 給 AI 工具的完整指示：可直接貼上，也會在建置時產生成固定的純文字檔。
export function agentPrompt(selection) {
  const { agentSteps: steps } = TEXT;
  const fromTemplate = usesTemplate(selection);
  const needsGuard = selection.has("mongodb") && !fromTemplate;
  const order = [
    steps.prepare,
    steps.install,
    fromTemplate && steps.template,
    needsGuard && steps.guard,
    steps.files,
    steps.integrate,
    steps.secrets,
    steps.verify,
    steps.deploy,
  ].filter(Boolean);

  const sections = [
    `# 用 ${SITE.name} 建立網站`,
    TEXT.agentIntro.join("\n\n"),
    `選用工具：${selectedTools(selection).map((tool) => tool.name).join("、")}`,
    notices(selection).length > 0 && `## 先告訴使用者\n\n${bullets(notices(selection))}`,
    `## 執行步驟\n\n${numbered(order)}`,
    `## 遇到以下情況必須停下來問使用者\n\n${bullets(TEXT.stopRules)}`,
    `## 安裝指令\n\n${fence("bash", installCommands(selection).join("\n"))}`,
    `## AGENTS.md\n\n${fence("markdown", agentsMd(selection))}`,
    `## .env.example\n\n${fence("dotenv", envExample(selection))}`,
    `## 部署清單\n\n${fence("markdown", deployMd(selection))}`,
  ];
  if (needsGuard) {
    sections.push(
      `## 權限檢查層\n\n\`lib/db/connect.js\`\n\n${fence("js", CONNECT_SOURCE)}\n\n\`lib/db/guard.js\`\n\n${fence("js", GUARD_SOURCE)}`,
    );
  }
  return sanitize(`${sections.filter(Boolean).join("\n\n")}\n`);
}

export function llmsTxt() {
  const link = (preset) => `${SITE.url}/ai/${preset.id}.txt`;
  return sanitize(`# ${SITE.name}

> 協助使用者用免費技術棧建立並部署網站。這裡提供固定的純文字說明，不需要登入，也不收集資料。

## 使用方式

1. 問使用者想做哪一種網站，並從下列組合擇一。
2. 讀取對應的說明，依照其中步驟在使用者的電腦上執行。
3. 需要其他工具組合時，請使用者到首頁勾選，再按「複製給 AI」。

## 組合

${PRESETS.map((preset) => `- [${preset.name}](${link(preset)}): ${preset.description}`).join("\n")}
`);
}

export function officialLinks() {
  const url = templateUrl();
  if (!url) return { template: null, deploy: null };
  const query = new URLSearchParams({
    "repository-url": url,
    env: TEMPLATE_ENV.join(","),
    envDescription: "各變數說明請見範本的 .env.example",
    envLink: `${SITE.repoUrl}/blob/main/${SITE.templateDir}/.env.example`,
  });
  return { template: url, deploy: `https://vercel.com/new/clone?${query}` };
}
