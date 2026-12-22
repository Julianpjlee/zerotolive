// 確認 website/ 與 template/ 完全獨立：node scripts/check-boundaries.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { render, TARGET } from "./sync-guard.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["node_modules", ".next", "out", ".git"]);
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|@(?:import|source|plugin|config)\s+(?:not\s+)?)["']([^"']+)["']/g;
const errors = [];

function* walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) errors.push(`不允許捷徑檔：${relative(root, path)}`);
    else if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

for (const name of ["website", "template"]) {
  const base = join(root, name);
  for (const file of ["package.json", "package-lock.json", "README.md", "AGENTS.md"]) {
    if (!existsSync(join(base, file))) errors.push(`${name}/ 缺少自己的 ${file}`);
  }

  const { dependencies, devDependencies } = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
  for (const [dependency, version] of Object.entries({ ...dependencies, ...devDependencies })) {
    if (/^(file|link|workspace|portal):|^\.{1,2}\//.test(version)) {
      errors.push(`${name}/package.json 不可引用本機套件：${dependency}`);
    }
  }

  for (const file of walk(base)) {
    if (!/\.(m?js|jsx|css)$/.test(file)) continue;
    for (const [, target] of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const path = target.startsWith("@/")
        ? resolve(base, target.slice(2))
        : target.startsWith(".") && resolve(dirname(file), target);
      if (path && !path.startsWith(base + sep)) {
        errors.push(`${relative(root, file)} 引用了資料夾外的檔案：${target}`);
      }
    }
  }
}

for (const file of ["package.json", "node_modules"]) {
  if (existsSync(join(root, file))) errors.push(`根目錄不可有 ${file}，避免兩邊共用套件`);
}

if (readFileSync(TARGET, "utf8") !== render()) {
  errors.push("網站內的權限層副本已過期，請執行 node scripts/sync-guard.mjs");
}

if (errors.length > 0) {
  console.error(errors.map((error) => `✗ ${error}`).join("\n"));
  process.exit(1);
}
console.log("✓ website/ 與 template/ 彼此獨立");
