// 確認 website/、template/ 與 hosting/ 完全獨立：node scripts/check-boundaries.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isSynced, TARGET } from "./sync-guard.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["node_modules", ".next", "out", ".git", ".wrangler", "dist"]);
const PROJECTS = ["website", "template", "hosting"];
// 檢查所有看起來像路徑的字串，不管用哪一種寫法引用；url() 可以不加引號，另外處理。
const PATHS = [
  /["'`]((?:\.{1,2}|@)\/[^"'`\n]*)["'`]/g,
  /(?:\b(?:from|import|require|URL)\s*\(?\s*|\b(?:baseUrl|cwd|root)"?:\s*|\b\w+Sync\(\s*)["'`](\.\.)["'`]/g,
  /\burl\(\s*((?:\.{1,2}|@)\/[^)"'\s]+)/g,
];
// join(root, "..") 或 `${root}/../` 這類分段寫法。這是防呆檢查，不能阻擋刻意組出來的路徑。
const CALL = String.raw`\b(?:join|resolve)\((?:[^;]*?,)?\s*`;
const PARENT_SEGMENT = new RegExp(CALL + /["'`]\.\.["'`]|[^."'`\s]\/\.\.\/|["'`]\/\.\.\//.source);
const names = (folder) => new RegExp(`["'\`/]${folder}/|${CALL}["'\`]${folder}["'\`]`);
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

for (const name of PROJECTS) {
  const base = join(root, name);
  for (const file of ["package.json", "package-lock.json", "README.md", "AGENTS.md"]) {
    if (!existsSync(join(base, file))) errors.push(`${name}/ 缺少自己的 ${file}`);
  }

  if (!existsSync(join(base, "package.json"))) continue;

  const { scripts, dependencies, devDependencies, optionalDependencies, peerDependencies } = JSON.parse(
    readFileSync(join(base, "package.json"), "utf8"),
  );
  for (const [script, command] of Object.entries(scripts ?? {})) {
    if (command.includes("..")) errors.push(`${name}/package.json 的指令 ${script} 不可使用上層資料夾`);
  }
  const packages = { ...dependencies, ...devDependencies, ...optionalDependencies, ...peerDependencies };
  for (const [dependency, version] of Object.entries(packages)) {
    if (/^(git\+)?(file|link|workspace|portal):|^\.{0,2}\/|^[a-z]:[\\/]/i.test(version)) {
      errors.push(`${name}/package.json 不可引用本機套件：${dependency}`);
    }
  }

  for (const file of walk(base)) {
    // template-source.js 是範本原始碼的純文字副本，裡面的路徑不是引用。
    if (!/\.([cm]?[jt]sx?|css|json)$/.test(file) || file === TARGET || file.endsWith("package-lock.json")) continue;
    const source = readFileSync(file, "utf8").replace(/https?:\/\/[^\s"'`)]+/g, "");
    if (PARENT_SEGMENT.test(source)) errors.push(`${relative(root, file)} 不可使用上層資料夾 ".."`);
    for (const other of PROJECTS) {
      if (other !== name && names(other).test(source)) errors.push(`${relative(root, file)} 寫出了 ${other}/ 的路徑`);
    }
    for (const [, target] of PATHS.flatMap((pattern) => [...source.matchAll(pattern)])) {
      const path = target.startsWith("@/")
        ? resolve(base, target.slice(2))
        : resolve(dirname(file), target);
      if (path !== resolve(base) && !path.startsWith(resolve(base) + sep)) {
        errors.push(`${relative(root, file)} 引用了資料夾外的檔案：${target}`);
      }
    }
  }
}

for (const file of ["package.json", "node_modules"]) {
  if (existsSync(join(root, file))) errors.push(`根目錄不可有 ${file}，避免共用套件`);
}

if (!isSynced()) {
  errors.push("網站內的範本檔案副本已過期，請執行 node scripts/sync-guard.mjs");
}

if (errors.length > 0) {
  console.error(errors.map((error) => `✗ ${error}`).join("\n"));
  process.exit(1);
}
console.log("✓ website/、template/ 與 hosting/ 彼此獨立");
