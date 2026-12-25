import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { authSecret } from "../lib/auth-secret.js";

const KEYS = ["BETTER_AUTH_SECRET", "MONGODB_URI", "VERCEL_ENV", "NODE_ENV"];
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
const setEnv = (values) => {
  for (const key of KEYS) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
};
const uri = (password, rest = "cluster.example.mongodb.net/?retryWrites=true") =>
  `mongodb+srv://Vercel-Admin-x:${password}@${rest}`;
const STRONG = "k3Jx9Qm2Zp7Lw4Ts8VbN";
const derive = (values) => (setEnv(values), authSecret());

describe("登入密鑰", () => {
  afterEach(() => setEnv(original));

  it("有設定 BETTER_AUTH_SECRET 時以它為準，太短會拒絕", () => {
    const secret = "s".repeat(40);
    assert.equal(derive({ BETTER_AUTH_SECRET: secret, MONGODB_URI: uri(STRONG) }), secret);
    assert.equal(derive({ BETTER_AUTH_SECRET: secret }), secret);
    assert.throws(() => derive({ BETTER_AUTH_SECRET: "short", MONGODB_URI: uri(STRONG) }), /至少需要 32/);
  });

  it("沒有設定時由資料庫密碼推導，結果固定且不含密碼", () => {
    const first = derive({ MONGODB_URI: uri(STRONG), VERCEL_ENV: "production" });
    assert.match(first, /^[0-9a-f]{64}$/);
    assert.ok(!first.includes(STRONG));
    assert.equal(derive({ MONGODB_URI: uri(STRONG), VERCEL_ENV: "production" }), first);
    // 連線字串的其他參數不影響結果，密碼經過編碼時也一樣。
    assert.equal(
      derive({ MONGODB_URI: uri(STRONG, "cluster.example.mongodb.net/?appName=x"), VERCEL_ENV: "production" }),
      first,
    );
    assert.equal(derive({ MONGODB_URI: uri(STRONG.replace("k", "%6B")), VERCEL_ENV: "production" }), first);
    // 同一個連線字串換了環境，不會沿用上一個環境的結果。
    assert.notEqual(derive({ MONGODB_URI: uri(STRONG), VERCEL_ENV: "preview" }), first);
    // 密碼裡有 @ 時，整段密碼都要算進去。
    assert.notEqual(derive({ MONGODB_URI: uri(`${STRONG}@tail`), VERCEL_ENV: "production" }), first);
  });

  it("密碼、主機、資料庫或環境不同時，密鑰也不同", () => {
    const base = derive({ MONGODB_URI: uri(STRONG), VERCEL_ENV: "production" });
    const others = [
      { MONGODB_URI: uri(`${STRONG}x`), VERCEL_ENV: "production" },
      { MONGODB_URI: uri(STRONG, "other.example.mongodb.net/"), VERCEL_ENV: "production" },
      { MONGODB_URI: uri(STRONG, "cluster.example.mongodb.net/shop"), VERCEL_ENV: "production" },
      { MONGODB_URI: uri(STRONG), VERCEL_ENV: "preview" },
    ].map(derive);
    assert.equal(new Set([base, ...others]).size, others.length + 1);
  });

  it("密碼太短、太簡單或沒有密碼時不推導", () => {
    for (const value of [
      uri("hunter2"),
      uri("aaaaaaaaaaaaaaaaaaaaaaaa"),
      uri("abcabcabcabcabcabcabc"),
      // 自己建立的資料庫帳號，密碼再長也不推導。
      `mongodb+srv://admin:${STRONG}@cluster.example.mongodb.net/`,
      `mongodb+srv://Vercel-Admin-x@cluster.example.mongodb.net/`,
      "mongodb://localhost:27017/app",
      "",
      undefined,
    ]) {
      assert.throws(() => derive({ MONGODB_URI: value }), /缺少環境變數 BETTER_AUTH_SECRET/, String(value));
    }
  });
});
