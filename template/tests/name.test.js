import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { databaseOptions } from "../lib/db/name.js";

const original = { VERCEL_ENV: process.env.VERCEL_ENV, NODE_ENV: process.env.NODE_ENV };
const setEnv = (values) => {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
};

describe("資料庫名稱", () => {
  afterEach(() => setEnv(original));

  it("連線字串有寫名稱時，以它為準", () => {
    setEnv({ VERCEL_ENV: "preview" });
    for (const uri of [
      "mongodb+srv://user:pass@cluster.example.mongodb.net/my-app?retryWrites=true",
      "mongodb://localhost:27017/my-app",
      "mongodb://a.example:27017,b.example:27017/my-app?replicaSet=rs0",
    ]) {
      assert.deepEqual(databaseOptions(uri), {}, uri);
    }
  });

  it("沒有寫名稱時，正式、預覽與本機各用自己的資料庫", () => {
    const unnamed = [
      "mongodb+srv://user:pass@cluster.example.mongodb.net/?retryWrites=true",
      "mongodb+srv://user:pass@cluster.example.mongodb.net",
      "mongodb+srv://user:pass@cluster.example.mongodb.net?appName=x/y",
      "mongodb://localhost:27017/",
    ];
    const name = (env, uri = unnamed[0]) => (setEnv(env), databaseOptions(uri).dbName);
    for (const uri of unnamed) assert.equal(name({ VERCEL_ENV: "production", NODE_ENV: "production" }, uri), "app", uri);
    assert.equal(name({ VERCEL_ENV: "preview", NODE_ENV: "production" }), "app-preview");
    assert.equal(name({ VERCEL_ENV: "development", NODE_ENV: "development" }), "app-development");
    assert.equal(name({ VERCEL_ENV: undefined, NODE_ENV: "production" }), "app");
    assert.equal(name({ VERCEL_ENV: undefined, NODE_ENV: undefined }), "app-development");
    assert.equal(name({ VERCEL_ENV: "Staging 1", NODE_ENV: "production" }), "app-staging-1");
  });
});
