// 把網站附給 AI 的付款程式碼放進範本副本，再執行它附帶的測試：node scripts/test-payment.mjs
// 需要先在 template/ 安裝套件；設定 TEST_MONGODB_URI 才會測試訂單。加上資料夾路徑時，會保留組好的專案。
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PAYMENT_SOURCE } from "../website/lib/payment-source.js";
import { TOOLS } from "../website/lib/stack-config.js";

const template = fileURLToPath(new URL("../template", import.meta.url));
const keep = process.argv[2];
const SKIP = new Set(["node_modules", ".next"]);
const isPrivate = (name) => /^\.env/.test(name) && name !== ".env.example";
let failed = false;

for (const [id, files] of Object.entries(PAYMENT_SOURCE)) {
  const base = keep ? join(keep, id) : mkdtempSync(join(tmpdir(), "payment-"));
  cpSync(template, base, {
    recursive: true,
    filter: (path) => path === template || (!SKIP.has(basename(path)) && !isPrivate(basename(path))),
  });
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(base, path)), { recursive: true });
    writeFileSync(join(base, path), source);
  }

  // 與指示中的步驟相同：允許把表單送到付款頁。
  const config = join(base, "next.config.mjs");
  const hosts = TOOLS.find((tool) => tool.id === id).formAction.join(" ");
  writeFileSync(config, readFileSync(config, "utf8").replace("form-action 'self'", `form-action 'self' ${hosts}`));

  if (!keep) {
    symlinkSync(join(template, "node_modules"), join(base, "node_modules"), "junction");
    console.log(`\n── ${id} ──`);
    failed = spawnSync(process.execPath, ["--test", "tests/payment.test.js"], { cwd: base, stdio: "inherit" }).status !== 0 || failed;
    rmSync(base, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
