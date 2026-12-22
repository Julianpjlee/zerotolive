// 把範本中要附給 AI 的檔案複製一份給網站，讓網站不需要引用範本：node scripts/sync-guard.mjs
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ATTACHED_FILES } from "../website/lib/stack-config.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const escape = (text) => text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
const paths = [...Object.values(ATTACHED_FILES).flat(), "lib/email.js"];

export const TARGET = join(root, "website", "lib", "template-source.js");

export function render() {
  const entries = paths.map((path) => {
    const source = readFileSync(join(root, "template", path), "utf8").replaceAll("\r\n", "\n");
    return `  ${JSON.stringify(path)}: \`${escape(source)}\`,\n`;
  });
  return `// 自動產生，請勿手動修改。更新方式：在專案根目錄執行 node scripts/sync-guard.mjs
export const TEMPLATE_SOURCE = {
${entries.join("")}};
`;
}

export const isSynced = () =>
  existsSync(TARGET) && readFileSync(TARGET, "utf8").replaceAll("\r\n", "\n") === render();

// 比對實際路徑，專案放在含中文或空白的資料夾時也能執行。
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(TARGET, render());
  console.log(`✓ 已更新 website/lib/template-source.js（${paths.length} 個檔案）`);
}
