/**
 * 靜態匯出後的處理：
 * 1. 把 Next.js 與 Radix UI 產生的行內腳本、樣式抽成獨立檔案，讓 CSP 不必開放 'unsafe-inline'。
 * 2. 產生給 AI 讀的純文字說明。
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentPrompt, AI_PRESETS, aiFiles, llmsTxt, presetSelection } from "../lib/generate.js";

const OUT = "out";
const INLINE_DIR = "_next/static/inline";
const INLINE_STYLE = /\sstyle="([^"]*)"/g;
const INLINE_SCRIPT = /<script((?:(?!\ssrc=)[^>])*)>([\s\S]*?)<\/script>/g;

const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);
const decode = (text) => text.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");

function extract(html) {
  const files = new Map();
  const rules = new Map();
  const save = (content, extension) => {
    const file = `${INLINE_DIR}/${hash(content)}.${extension}`;
    files.set(file, content);
    return `/${file}`;
  };

  // 先處理腳本，剩下的 HTML 才不會誤把腳本內容當成樣式屬性。
  let result = html.replace(
    INLINE_SCRIPT,
    (_, attributes, code) => `<script${attributes} src="${save(code, "js")}"></script>`,
  );
  result = result.replace(INLINE_STYLE, (_, value) => {
    const id = hash(value);
    rules.set(id, `[data-inline-style="${id}"]{${decode(value)}}`);
    return ` data-inline-style="${id}"`;
  });
  if (rules.size > 0) {
    const href = save([...rules.values()].join("\n"), "css");
    result = result.replace("</head>", `<link rel="stylesheet" href="${href}"/></head>`);
  }
  return { result, files };
}

mkdirSync(join(OUT, INLINE_DIR), { recursive: true });

const pages = readdirSync(OUT, { recursive: true }).filter((file) => file.endsWith(".html"));
for (const page of pages) {
  const { result, files } = extract(readFileSync(join(OUT, page), "utf8"));
  if (/<script(?![^>]*\ssrc=)|\sstyle="|<style/.test(result)) {
    throw new Error(`${page} 仍有會被 CSP 擋下的行內腳本或樣式`);
  }
  for (const [file, content] of files) writeFileSync(join(OUT, file), content);
  writeFileSync(join(OUT, page), result);
}

mkdirSync(join(OUT, "ai", "files"), { recursive: true });
writeFileSync(join(OUT, "llms.txt"), llmsTxt());
for (const preset of AI_PRESETS) {
  writeFileSync(join(OUT, "ai", `${preset.id}.txt`), agentPrompt(presetSelection(preset)));
}
for (const [name, source] of aiFiles()) writeFileSync(join(OUT, "ai", "files", name), source);

console.log(`✓ 已處理 ${pages.length} 個頁面，並產生 llms.txt 與 ${AI_PRESETS.length} 份 AI 說明`);
