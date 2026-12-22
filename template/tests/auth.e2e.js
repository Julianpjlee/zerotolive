// 啟動真正的網站，走完註冊、設定密碼與登入。需要 TEST_MONGODB_URI（專用測試資料庫）：npm run test:auth
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";

const databaseUri = process.env.TEST_MONGODB_URI;
if (!databaseUri) {
  console.error("請先設定 TEST_MONGODB_URI（專用測試資料庫）");
  process.exit(1);
}

const run = randomBytes(4).toString("hex");
const address = (name) => `${name}-${run}@example.com`;
let base;
let server;
let log = "";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, message) {
  for (let i = 0; i < 240; i++) {
    const value = await check();
    if (value) return value;
    if (server?.exitCode != null) break;
    await wait(250);
  }
  throw new Error(`${message}\n${log.slice(-2000)}`);
}

const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const post = (path, body, headers = {}) =>
  fetch(`${base}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, ...headers },
    body: JSON.stringify(body),
  });

const tokens = (email) =>
  log
    .split("[開發模式信件]")
    .filter((mail) => mail.includes(`收件人：${email}\n`))
    .map((mail) => mail.match(/reset-password\?token=([\w%-]+)/)[1]);
const signIn = (email, password) => post("/sign-in/email", { email, password });

describe("登入流程", () => {
  before(async () => {
    const port = await freePort();
    base = `http://localhost:${port}`;
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(port)], {
      env: {
        ...process.env,
        MONGODB_URI: databaseUri,
        BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
        BETTER_AUTH_URL: "",
        // 清空寄信設定，信件只會印在終端機，不會真的寄出。
        RESEND_API_KEY: "",
        MAILGUN_API_KEY: "",
        GOOGLE_CLIENT_ID: "",
        GOOGLE_CLIENT_SECRET: "",
      },
    });
    for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => (log += chunk));
    await until(() => fetch(`${base}/api/auth/ok`).then((r) => r.ok, () => false), "網站沒有啟動。如果 npm run dev 還開著，請先關閉");
  });
  after(() => server?.kill());

  it("別人先用我的信箱註冊，也拿不到我的帳號", async () => {
    const email = address("victim");
    assert.equal((await post("/sign-up/email", { name: "攻擊者", email, password: "attacker-pass-1" })).status, 200);
    assert.equal((await signIn(email, "attacker-pass-1")).status, 401);

    await post("/sign-up/email", { name: "本人", email, password: "" });
    const [first, second] = await until(() => tokens(email).length === 2 && tokens(email), "沒有收到兩封信");
    assert.equal((await post("/reset-password", { newPassword: "owner-pass-1", token: first })).status, 200);
    assert.equal((await signIn(email, "attacker-pass-1")).status, 401);
    assert.equal((await signIn(email, "owner-pass-1")).status, 200);
    // 用過一個連結後，其他連結一併失效。
    assert.equal((await post("/reset-password", { newPassword: "again-pass-1", token: second })).status, 400);
  });

  it("註冊不接受多餘的欄位，名稱以信箱主人填寫的為準", async () => {
    const email = address("fields");
    const extra = { name: "攻擊者", email, password: "", image: "https://evil.example/x.png" };
    assert.equal((await post("/sign-up/email", extra)).status, 400);
    await post("/sign-up/email", { name: "攻擊者", email, password: "" });
    await post("/sign-up/email", { name: "本人", email, password: "" });
    await post("/sign-up/email", { name: "攻擊者", email, password: "" });
    const token = await until(() => tokens(email).length === 3 && tokens(email)[1], "沒有收到信");
    await post("/reset-password", { newPassword: "owner-pass-1", token });
    const { user } = await (await signIn(email, "owner-pass-1")).json();
    assert.deepEqual([user.name, user.image ?? null], ["本人", null]);
  });

  it("別人先註冊時填的名稱，不會出現在用忘記密碼啟用的帳號", async () => {
    const email = address("renamed");
    await post("/sign-up/email", { name: "攻擊者", email, password: "" });
    await post("/request-password-reset", { email, redirectTo: "/reset-password" });
    const token = await until(() => tokens(email).length === 2 && tokens(email).at(-1), "沒有收到信");
    await post("/reset-password", { newPassword: "owner-pass-1", token });
    const { user } = await (await signIn(email, "owner-pass-1")).json();
    assert.equal(user.name, email.split("@")[0]);
  });

  it("同一個信箱最多寄出 5 個有效連結，回應不變", async () => {
    const email = address("bomb");
    for (let count = 0; count < 7; count += 1) {
      const response = await post("/sign-up/email", { name: "測試", email, password: "" });
      assert.deepEqual([response.status, await response.text()], [200, '{"status":true}']);
    }
    assert.equal((await post("/request-password-reset", { email, redirectTo: "/reset-password" })).status, 200);
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(tokens(email).length, 5);
    const reset = await post("/reset-password", { newPassword: "owner-pass-1", token: tokens(email)[0] });
    assert.equal(reset.status, 200);
  });

  it("同時送出多次註冊，回應也相同", async () => {
    const send = async () => {
      const response = await post("/sign-up/email", { name: "測試", email: address("race"), password: "" });
      return [response.status, await response.text(), response.headers.get("content-type")];
    };
    const responses = [...(await Promise.all([send(), send(), send()])), await send()];
    for (const response of responses) assert.deepEqual(response, responses.at(-1));
    assert.equal(responses[0][0], 200);
  });

  it("已註冊與未註冊的信箱，回應完全相同", async () => {
    const shape = async (email) => {
      const response = await post("/sign-up/email", { name: "測試", email, password: "" });
      return [response.status, await response.text(), response.headers.get("set-cookie")];
    };
    assert.deepEqual(await shape(address("victim")), await shape(address("nobody")));
  });

  it("忘記密碼會寄出可用的連結", async () => {
    const email = address("victim");
    const count = tokens(email).length;
    await post("/request-password-reset", { email, redirectTo: "/reset-password" });
    const token = await until(() => tokens(email).length > count && tokens(email).at(-1), "沒有收到重設信");
    assert.equal((await post("/reset-password", { newPassword: "owner-pass-2", token })).status, 200);
    assert.equal((await signIn(email, "owner-pass-2")).status, 200);
  });

  it("名稱太長會被拒絕，更新時也會截短", async () => {
    const email = address("victim");
    const tooLong = await post("/sign-up/email", { name: "x".repeat(81), email: address("long"), password: "" });
    assert.equal(tooLong.status, 400);
    const cookie = (await signIn(email, "owner-pass-2")).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    await post("/update-user", { name: "x".repeat(5000) }, { cookie });
    const session = await (await fetch(`${base}/api/auth/get-session`, { headers: { cookie } })).json();
    assert.equal(session.user.name.length, 80);
  });

  it("其他網站不能送出登入請求", async () => {
    const response = await post("/sign-up/email", { name: "x", email: address("x") }, { origin: "https://evil.example" });
    assert.equal(response.status, 403);
  });
});
