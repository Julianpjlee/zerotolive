// 把範本的權限層複製一份給網站，讓網站不需要引用範本：node scripts/sync-guard.mjs
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const escape = (text) => text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
const read = (name) => escape(readFileSync(new URL(`template/lib/db/${name}`, root), "utf8"));

export const TARGET = new URL("website/lib/guard-source.js", root);

export const render = () => `// 自動產生，請勿手動修改。更新方式：在專案根目錄執行 node scripts/sync-guard.mjs
export const CONNECT_SOURCE = \`${read("connect.js")}\`;
export const GUARD_SOURCE = \`${read("guard.js")}\`;
`;

if (process.argv[1] === new URL(import.meta.url).pathname) writeFileSync(TARGET, render());
