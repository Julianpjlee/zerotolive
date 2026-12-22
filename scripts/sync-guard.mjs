// 把範本的權限層原始碼同步到網站：npm run sync:guard
import { readFileSync, writeFileSync } from "node:fs";

const escape = (text) => text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
const read = (name) => escape(readFileSync(`template/lib/db/${name}`, "utf8"));

writeFileSync(
  "lib/guard-source.js",
  `// 由 template/lib/db 同步而來，執行 npm run sync:guard 更新，請勿手動修改。
export const CONNECT_SOURCE = \`${read("connect.js")}\`;
export const GUARD_SOURCE = \`${read("guard.js")}\`;
`,
);
