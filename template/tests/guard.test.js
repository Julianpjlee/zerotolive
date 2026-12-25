import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { defineModel, guard, GuardError, publicReader, updateVerified } from "../lib/db/guard.js";

// 測試專用的 model，與網站的業務資料無關；換掉 lib/db/models/ 的範例不會影響這裡。
let peek = null;
const Item = defineModel(
  "GuardTestItem",
  {
    name: {
      type: String,
      required: true,
      maxlength: 80,
      validate: {
        validator() {
          return peek ? peek() : true;
        },
      },
    },
    amount: { type: Number, default: 0 },
    tags: { type: [String], default: undefined },
    published: { type: Boolean, default: false },
    secret: { type: String, select: false },
    notes: [{ type: String, select: false }],
  },
  { publicWhen: { published: true } },
);
const Private = defineModel("GuardTestPrivate", { name: String });
const Ticket = defineModel(
  "GuardTestTicket",
  { code: { type: String, unique: true }, status: { type: String, enum: ["open", "done"], default: "open" }, price: { type: Number, immutable: true }, nest: { fixed: { type: Number, immutable: true } } },
  { verifiedKey: "code" },
);

const alice = { user: { id: "alice" } };
const bob = { user: { id: "bob" } };
const databaseUri = process.env.TEST_MONGODB_URI;

if (!databaseUri) {
  console.warn("\n⚠ 沒有設定 TEST_MONGODB_URI，資料隔離測試不會執行。以下的「通過」不包含資料隔離。\n");
}

describe("繞過權限層會被擋下（不需要資料庫）", () => {
  const id = new mongoose.Types.ObjectId();
  const off = { middleware: false };
  const directCalls = {
    hydrate: () => Item.hydrate({ _id: id, ownerId: "x" }),
    discriminator: () => Item.discriminator("GuardTestChild", new mongoose.Schema({})),
    "create（關閉 middleware）": () => Item.create([{ name: "x", ownerId: "x" }], off),
    "insertOne（關閉 middleware）": () => Item.insertOne({ name: "x", ownerId: "x" }, off),
    find: () => Item.find(),
    findOne: () => Item.findOne(),
    findById: () => Item.findById(id),
    exists: () => Item.exists({}),
    where: () => Item.where({}).find(),
    watch: () => Item.watch(),
    findOneAndUpdate: () => Item.findOneAndUpdate({}, { name: "x" }),
    findOneAndDelete: () => Item.findOneAndDelete({}),
    findOneAndReplace: () => Item.findOneAndReplace({}, { name: "x", ownerId: "x" }),
    replaceOne: () => Item.replaceOne({}, { name: "x", ownerId: "x" }),
    updateOne: () => Item.updateOne({}, { name: "x" }),
    updateMany: () => Item.updateMany({}, { name: "x" }),
    deleteOne: () => Item.deleteOne({}),
    deleteMany: () => Item.deleteMany({}),
    countDocuments: () => Item.countDocuments(),
    estimatedDocumentCount: () => Item.estimatedDocumentCount(),
    distinct: () => Item.distinct("name"),
    aggregate: () => Item.aggregate([{ $match: {} }]),
    create: () => Item.create({ name: "x", ownerId: "x" }),
    save: () => new Item({ name: "x", ownerId: "x" }).save(),
    insertMany: () => Item.insertMany([{ name: "x", ownerId: "x" }]),
    bulkWrite: () => Item.bulkWrite([{ deleteMany: { filter: {} } }]),
    bulkSave: () => Item.bulkSave([new Item({ name: "x", ownerId: "x" })]),
    documentDeleteOne: () => new Item({ name: "x", ownerId: "x" }).deleteOne(),
    documentUpdateOne: () => new Item({ name: "x", ownerId: "x" }).updateOne({ name: "y" }),
    "find（關閉 middleware）": () => Item.find({}, null, off),
    "deleteMany（關閉 middleware）": () => Item.deleteMany({}, off),
    "aggregate（關閉 middleware）": () => Item.aggregate([], off),
    "save（關閉 middleware）": () => new Item({ name: "x", ownerId: "x" }).save(off),
  };

  for (const [name, call] of Object.entries(directCalls)) {
    it(name, { timeout: 3000 }, async () => {
      await assert.rejects(async () => await call(), GuardError);
    });
  }

  it("未登入", () => {
    assert.throws(() => guard(Item, null), GuardError);
    assert.throws(() => guard(Item, { user: {} }), GuardError);
    assert.throws(() => guard(Item, { user: { id: { $ne: null } } }), GuardError);
  });

  it("不接受 defineModel 以外的 model", () => {
    const Raw = mongoose.model("GuardTestRaw", new mongoose.Schema({ name: String }));
    assert.throws(() => guard(Raw, alice), GuardError);
    assert.throws(() => publicReader(Raw), GuardError);
  });

  it("沒有設定 publicWhen 就不能公開讀取", () => {
    assert.throws(() => publicReader(Private), GuardError);
    const reader = publicReader(Item);
    assert.deepEqual(Object.keys(reader).sort(), ["count", "get", "list", "listPage"]);
  });

  it("拒絕運算子注入與竄改擁有者", async () => {
    const items = guard(Item, alice);
    const id = String(new mongoose.Types.ObjectId());
    await assert.rejects(items.list({ filter: { name: { $ne: null } } }), GuardError);
    await assert.rejects(items.list({ filter: { $or: [] } }), GuardError);
    await assert.rejects(items.list({ filter: { ownerId: "bob" } }), GuardError);
    await assert.rejects(items.count({ name: ["a"] }), GuardError);
    await assert.rejects(items.create({ name: "x", ownerId: "bob" }), GuardError);
    await assert.rejects(items.create({ name: "x", tags: [{ $gt: "" }] }), GuardError);
    await assert.rejects(items.update(id, { ownerId: "bob" }), GuardError);
    await assert.rejects(items.sum("name"), GuardError);
  });

  it("拒絕不存在的欄位與不合法的排序", async () => {
    const items = guard(Item, alice);
    for (const field of ["nmae", "constructor", "toString"]) {
      await assert.rejects(items.count({ [field]: "x" }), GuardError);
      await assert.rejects(items.list({ sort: { [field]: 1 } }), GuardError);
    }
    await assert.rejects(items.list({ sort: { name: { $meta: "textScore" } } }), GuardError);
    await assert.rejects(publicReader(Item).list({ sort: { ownerId: 1 } }), GuardError);
  });

  it("可以重複使用同一個 Schema，重新定義時採用新欄位", () => {
    const Part = new mongoose.Schema({ label: String });
    defineModel("GuardTestParts", { parts: [Part] });
    const Again = defineModel("GuardTestParts", { parts: [Part], note: String });
    assert.ok(Again.schema.path("note"));
  });
});

describe("第三方通知的更新入口（不需要資料庫）", () => {
  it("沒有設定 verifiedKey，或欄位可能重複時不能使用", async () => {
    await assert.rejects(updateVerified(Item, { name: "x" }, { amount: 1 }), GuardError);
    assert.throws(() => defineModel("GuardTestLoose", { code: String }, { verifiedKey: "code" }), GuardError);
  });
  it("一定要指定單筆資料，而且不能改擁有者或使用查詢運算子", async () => {
    for (const match of [{}, { status: "open" }, { code: "" }, { code: undefined }, { code: { $ne: null } }, { code: ["a"] }]) {
      await assert.rejects(updateVerified(Ticket, match, { status: "done" }), GuardError);
    }
    await assert.rejects(updateVerified(Ticket, { code: "a", typo: 1 }, { status: "done" }), GuardError);
    for (const data of [{ ownerId: "bob" }, { $set: { ownerId: "bob" } }, { status: { $ne: 1 } }, { code: "b" }, { price: 1 }, { nest: null }]) {
      await assert.rejects(updateVerified(Ticket, { code: "a" }, data), GuardError);
    }
  });
});

describe("資料隔離（需要 TEST_MONGODB_URI）", { skip: !databaseUri }, () => {
  const clear = async () => {
    for (const session of [alice, bob]) {
      const items = guard(Item, session);
      let rest;
      while ((rest = await items.listPage({ limit: 100 })).items.length > 0) {
        for (const item of rest.items) await items.remove(item._id);
      }
    }
  };
  before(async () => {
    process.env.MONGODB_URI = databaseUri;
    await clear();
  });
  after(async () => {
    await clear();
    await mongoose.disconnect();
  });

  it("使用者只能讀寫自己的資料", async () => {
    const created = await guard(Item, alice).create({ name: "Alice 的資料", amount: 5 });
    const id = String(created._id);
    const asBob = guard(Item, bob);

    assert.equal(await asBob.get(id), null);
    assert.equal(await asBob.get(created._id), null);
    assert.equal(await asBob.update(id, { name: "被竄改" }), null);
    assert.equal(await asBob.remove(id), false);
    assert.equal((await asBob.list()).length, 0);
    assert.equal(await asBob.count(), 0);
    assert.equal(await asBob.sum("amount"), 0);

    const asAlice = guard(Item, alice);
    assert.equal((await asAlice.get(id)).name, "Alice 的資料");
    assert.equal((await asAlice.update(created._id, { name: "新名稱" })).name, "新名稱");
    assert.equal(await asAlice.count(), 1);
    assert.equal(await asAlice.remove(id), true);
  });

  it("可以存陣列，也能分頁與合計超過 100 筆", async () => {
    const items = guard(Item, alice);
    const tagged = await items.create({ name: "標籤", tags: ["a", "b"] });
    assert.deepEqual((await items.get(tagged._id)).tags, ["a", "b"]);
    await items.remove(tagged._id);

    await Promise.all(Array.from({ length: 103 }, () => items.create({ name: "x", amount: 2 })));
    assert.equal(await items.count(), 103);
    assert.equal(await items.sum("amount"), 206);
    const first = await items.listPage({ limit: 100 });
    const second = await items.listPage({ limit: 100, page: 2 });
    assert.deepEqual([first.items.length, first.hasMore], [100, true]);
    assert.deepEqual([second.items.length, second.hasMore], [3, false]);
    const ids = (await items.list({ limit: 3, sort: { _id: 1 } })).map((item) => String(item._id));
    assert.deepEqual(ids, [...ids].sort());
    assert.equal(new Set([...first.items, ...second.items].map((item) => String(item._id))).size, 103);
  });

  it("公開讀取只看得到公開的資料，而且不含 ownerId", async () => {
    const draft = await guard(Item, bob).create({ name: "草稿" });
    const open = await guard(Item, bob).create({ name: "公開", published: true });
    const visitor = publicReader(Item);
    assert.equal(await visitor.get(draft._id), null);
    assert.equal((await visitor.get(open._id)).name, "公開");
    assert.equal((await visitor.get(open._id)).ownerId, undefined);
    assert.deepEqual((await visitor.list({ filter: { published: false } })).map((item) => item.name), ["公開"]);
  });

  it("自訂檢查程式也不能讀到別人的資料", async () => {
    const attempts = {
      "沒有範圍": () => Item.findOne({ name: "公開" }),
      "別人的範圍": () => Item.find({ ownerId: "bob" }),
      "關閉 middleware": () => Item.find({ ownerId: "alice" }, null, { middleware: false }),
    };
    for (const [name, attempt] of Object.entries(attempts)) {
      let caught;
      peek = async () => {
        try {
          await attempt();
        } catch (error) {
          caught = error;
        }
        return true;
      };
      const created = await guard(Item, alice).create({ name: "x" });
      peek = null;
      await guard(Item, alice).remove(created._id);
      assert.ok(caught instanceof GuardError, name);
    }
  });

  it("第三方通知只更新符合的那一筆，同時送達也只生效一次", async () => {
    const mine = await guard(Ticket, alice).create({ code: "alice-1" });
    const theirs = await guard(Ticket, bob).create({ code: "bob-1" });
    const attempts = [1, 2, 3, 4].map(() => updateVerified(Ticket, { code: "alice-1", status: "open" }, { status: "done" }));
    assert.equal((await Promise.all(attempts)).filter(Boolean).length, 1);
    assert.equal((await guard(Ticket, alice).get(mine._id)).status, "done");
    assert.equal((await guard(Ticket, bob).get(theirs._id)).status, "open");
    assert.equal(await updateVerified(Ticket, { code: "none" }, { status: "done" }), false);
    await assert.rejects(updateVerified(Ticket, { code: "bob-1" }, { status: "typo" }));
    await guard(Ticket, alice).remove(mine._id);
    await guard(Ticket, bob).remove(theirs._id);
  });

  it("model 重新載入後，先前載入的那一份仍可使用", async () => {
    await mongoose.disconnect();
    globalThis.__mongoose.promise = null;
    const First = defineModel("GuardTestReload", { name: String });
    defineModel("GuardTestReload", { name: String });
    assert.equal(await guard(First, alice).count(), 0);
  });

  it("公開讀取不能用隱藏欄位篩選或排序", async () => {
    const open = await guard(Item, bob).create({ name: "有隱藏欄位", published: true, secret: "s3cret" });
    const visitor = publicReader(Item);
    assert.equal((await visitor.get(open._id)).secret, undefined);
    await assert.rejects(visitor.count({ secret: "s3cret" }), GuardError);
    await assert.rejects(visitor.list({ filter: { secret: "s3cret" } }), GuardError);
    await assert.rejects(visitor.list({ sort: { secret: 1 } }), GuardError);
    await assert.rejects(visitor.count({ ownerId: "bob" }), GuardError);
    await assert.rejects(visitor.count({ notes: "x" }), GuardError);
    await assert.rejects(visitor.list({ sort: { notes: 1 } }), GuardError);
    // 擁有者自己仍然可以用它篩選。
    assert.equal(await guard(Item, bob).count({ secret: "s3cret" }), 1);
    await guard(Item, bob).remove(open._id);
  });

  it("全新的資料表同時寫入重複的值，只有一筆成功", async () => {
    const Unique = defineModel(`GuardTestUnique${Date.now()}`, { code: { type: String, unique: true } });
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map(() => guard(Unique, alice).create({ code: "same" })));
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(await guard(Unique, alice).count({ code: "same" }), 1);
    await mongoose.connection.dropCollection(Unique.collection.name);
  });

  it("unique 欄位已有重複資料時，讀寫都會拋出說明原因的錯誤", async () => {
    const name = `GuardTestDup${Date.now()}`;
    const Loose = defineModel(name, { code: String });
    await guard(Loose, alice).create({ code: "same" });
    await guard(Loose, alice).create({ code: "same" });
    const Strict = defineModel(name, { code: { type: String, unique: true } });
    await assert.rejects(guard(Strict, alice).count(), /索引建立失敗：unique 欄位已有重複的資料/);
    await assert.rejects(guard(Strict, alice).create({ code: "other" }), GuardError);
    await mongoose.connection.dropCollection(Strict.collection.name);
  });

  it("無效 id 不會拋錯", async () => {
    assert.equal(await guard(Item, alice).get("not-an-id"), null);
    assert.equal(await guard(Item, alice).get({ $ne: null }), null);
  });
});
