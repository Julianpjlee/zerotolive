import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  defineModel,
  guard,
  GuardError,
  isOwner,
  ownerInbox,
  publicReader,
  publicWriter,
  updateVerified,
} from "../lib/db/guard.js";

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

const Booking = defineModel(
  "GuardTestBooking",
  {
    name: { type: String, required: true, maxlength: 40 },
    slot: { type: String, required: true, maxlength: 20, unique: true },
    people: { type: Number, min: 1, max: 10 },
    status: { type: String, enum: ["new", "confirmed"], default: "new" },
    shown: { type: Boolean, default: false },
  },
  { publicWrite: { fields: ["name", "slot", "people"], perSenderPerHour: 2, perHour: 4, total: 5 }, publicWhen: { shown: true } },
);

const owner = { user: { id: "owner", email: "Boss@Example.com", emailVerified: true } };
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

describe("訪客新增與站長信箱（不需要資料庫）", () => {
  const text = { type: String, maxlength: 10 };
  it("publicWrite 的設定不完整或太寬鬆時不能建立 model", () => {
    const bad = [
      [{ a: text }, {}],
      [{ a: text }, { fields: [] }],
      [{ a: text }, { fields: ["missing"] }],
      [{ a: text }, { fields: ["ownerId"] }],
      [{ a: String }, { fields: ["a"] }],
      [{ a: { type: String, maxlength: 999999 } }, { fields: ["a"] }],
      [{ a: [String] }, { fields: ["a"] }],
      [{ a: { type: mongoose.Schema.Types.Mixed } }, { fields: ["a"] }],
      [{ a: { type: String, maxlength: "10" } }, { fields: ["a"] }],
      [{ a: Number }, { fields: ["a"] }],
      [{ a: { type: Number, min: 0 } }, { fields: ["a"] }],
      [{ a: text }, { fields: ["a"], perSenderPerHour: 10, perHour: 5 }],
      [{ a: text }, { fields: ["a"], perHour: 10_001 }],
      [{ a: text }, { fields: ["__proto__"] }],
      [{ a: text }, { fields: ["toString"] }],
      [{ a: { type: String, maxlength: 2001 } }, { fields: ["a"] }],
      // 欄位長度乘上 total 超過 50MB。
      [{ a: { type: String, maxlength: 2000 }, b: { type: String, maxlength: 2000 } }, { fields: ["a", "b"] }],
      [{ a: { type: String, maxlength: 500 } }, { fields: ["a"], total: 100_000 }],
      [{ a: text }, { fields: ["a"], total: 0 }],
      [{ a: text }, { fields: ["a"], perHour: 1.5 }],
      [{ a: text }, { fields: ["a"], typo: 1 }],
    ];
    for (const [definition, publicWrite] of bad) {
      assert.throws(() => defineModel("GuardTestBadWrite", definition, { publicWrite }), GuardError);
    }
    // 預設值就符合公開條件時，訪客送出的內容會不經審核直接公開。
    for (const shown of [{ type: Boolean, default: true }, { type: Boolean, default: () => true }]) {
      assert.throws(
        () => defineModel("GuardTestAutoPublish", { a: text, shown }, { publicWrite: { fields: ["a"] }, publicWhen: { shown: true } }),
        GuardError,
      );
    }
    for (const name of ["guard_counter", "guard_counters"]) assert.throws(() => defineModel(name, { a: text }), GuardError);
    assert.throws(
      () => defineModel("GuardTestPrepaid", { code: { type: String, unique: true, maxlength: 20 } }, { publicWrite: { fields: ["code"] }, verifiedKey: "code" }),
      GuardError,
    );
    assert.throws(
      () => defineModel("GuardTestSelfPublish", { a: text, shown: Boolean }, { publicWrite: { fields: ["a", "shown"] }, publicWhen: { shown: true } }),
      GuardError,
    );
  });

  it("沒有設定 publicWrite 或沒有 sender 時不能使用", () => {
    assert.throws(() => publicWriter(Item, { sender: "1.2.3.4" }), GuardError);
    assert.throws(() => publicWriter(Booking), GuardError);
    assert.throws(() => publicWriter(Booking, { sender: "" }), GuardError);
    assert.throws(() => ownerInbox(Item, owner), GuardError);
  });

  it("訪客只能填清單裡的欄位，也不能使用查詢運算子", async () => {
    const writer = publicWriter(Booking, { sender: "1.2.3.4" });
    for (const data of [
      { name: "a", slot: "s", status: "confirmed" },
      { name: "a", slot: "s", shown: true },
      { name: "a", slot: "s", ownerId: "alice" },
      { name: "a", slot: "s", _id: "x" },
      { name: "a", slot: "s", createdAt: new Date() },
      JSON.parse('{"name":"a","slot":"s","__proto__":null}'),
      { name: "a", slot: "s", constructor: "x" },
      { name: { $ne: null }, slot: "s" },
      { name: ["a"], slot: "s" },
      { $set: { name: "a" } },
    ]) {
      await assert.rejects(writer.create(data), GuardError);
    }
  });

  it("訪客的寫入入口沒有讀取、修改或刪除的方法", () => {
    assert.deepEqual(Object.keys(publicWriter(Booking, { sender: "1.2.3.4" })), ["create"]);
  });

  it("只有信箱已驗證、且列在 OWNER_EMAILS 的人是站長", () => {
    const before = process.env.OWNER_EMAILS;
    delete process.env.OWNER_EMAILS;
    assert.equal(isOwner(owner), false);
    process.env.OWNER_EMAILS = " boss@example.com , second@example.com,";
    assert.equal(isOwner(owner), true);
    assert.equal(isOwner({ user: { ...owner.user, emailVerified: false } }), false);
    assert.equal(isOwner({ user: { id: "x", email: "boss@example.com" } }), false);
    assert.equal(isOwner({ user: { ...owner.user, email: "other@example.com" } }), false);
    assert.equal(isOwner({ user: { ...owner.user, email: "" } }), false);
    assert.equal(isOwner({ user: { ...owner.user, email: { $ne: null } } }), false);
    // Kelvin 符號轉成小寫會變成 k，不能冒充。
    process.env.OWNER_EMAILS = "kate@example.com";
    assert.equal(isOwner({ user: { ...owner.user, email: "\u212Aate@example.com" } }), false);
    assert.equal(isOwner({ user: { ...owner.user, email: "kate@example.com " } }), false);
    assert.equal(isOwner({ user: { ...owner.user, email: "KATE@example.com" } }), true);
    process.env.OWNER_EMAILS = " boss@example.com , second@example.com,";
    assert.equal(isOwner(null), false);
    assert.throws(() => ownerInbox(Booking, alice), GuardError);
    assert.throws(() => ownerInbox(Booking, { user: { ...owner.user, emailVerified: false } }), GuardError);
    assert.throws(() => guard(Booking, { user: { id: "public:inbox" } }), GuardError);
    if (before === undefined) delete process.env.OWNER_EMAILS;
    else process.env.OWNER_EMAILS = before;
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

  it("訪客可以新增，但只有站長讀得到，而且有數量上限", async () => {
    process.env.OWNER_EMAILS = "boss@example.com";
    const inbox = ownerInbox(Booking, owner);
    const counters = mongoose.connection.collection("guard_counters");
    const reset = async () => {
      for (const item of await inbox.list()) await inbox.remove(item._id);
      await counters.deleteMany({ _id: /^GuardTestBooking\|/ });
    };
    const from = (sender) => publicWriter(Booking, { sender });
    await guard(Booking, alice).count(); // 先連線
    await reset();

    // 內容不合規則：不占名額。
    const visitor = from("1.1.1.1");
    assert.deepEqual(await visitor.create({ name: "x".repeat(41), slot: "11:00" }), { ok: false, reason: "invalid" });
    assert.deepEqual(await visitor.create({ slot: "11:00" }), { ok: false, reason: "invalid" });
    assert.deepEqual(await visitor.create({ name: "小華", slot: "11:00", people: 99 }), { ok: false, reason: "invalid" });
    // 同一來源每小時 2 筆。
    assert.deepEqual(await visitor.create({ name: "小明", slot: "10:00", people: 2 }), { ok: true });
    assert.deepEqual(await visitor.create({ name: "小華", slot: "11:00" }), { ok: true });
    assert.deepEqual(await visitor.create({ name: "小華", slot: "12:00" }), { ok: false, reason: "sender" });
    // 名額用完後，不能再用「重複」來試探哪些時段已被預約。
    assert.deepEqual(await visitor.create({ name: "小華", slot: "10:00" }), { ok: false, reason: "sender" });
    // 重複的時段會回報，而且用掉一個名額。
    assert.deepEqual(await from("5.5.5.5").create({ name: "小美", slot: "10:00" }), { ok: false, reason: "duplicate" });
    // 同一段 IPv6（/64）算同一個來源。
    await reset();
    assert.deepEqual(await from("2001:db8:1:2::1").create({ name: "a", slot: "v6-1" }), { ok: true });
    assert.deepEqual(await from("2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd").create({ name: "a", slot: "v6-2" }), { ok: true });
    assert.deepEqual(await from("2001:db8:1:2:9::9").create({ name: "a", slot: "v6-3" }), { ok: false, reason: "sender" });
    assert.deepEqual(await from("2001:db8:1:3::1").create({ name: "a", slot: "v6-4" }), { ok: true });

    await reset();
    await visitor.create({ name: "小明", slot: "10:00", people: 2 });
    await visitor.create({ name: "小華", slot: "11:00" });

    // 其他會員與公開讀取都看不到；站長看得到，但看不到擁有者欄位。
    assert.equal(await guard(Booking, alice).count(), 0);
    assert.equal(await publicReader(Booking).count(), 0);
    const items = await inbox.list({ sort: { slot: 1 } });
    assert.deepEqual(items.map((item) => [item.name, item.slot, item.status]), [["小明", "10:00", "new"], ["小華", "11:00", "new"]]);
    assert.deepEqual(Object.keys(items[0]).sort(), ["__v", "_id", "createdAt", "name", "people", "shown", "slot", "status", "updatedAt"]);
    await assert.rejects(inbox.list({ filter: { ownerId: "x" } }), GuardError);
    await assert.rejects(inbox.update(items[0]._id, { ownerId: "alice" }), GuardError);

    // 站長確認並公開後，公開讀取才看得到。
    const updated = await inbox.update(items[0]._id, { status: "confirmed", shown: true });
    assert.equal(updated.status, "confirmed");
    assert.ok(!("ownerId" in updated));
    const shown = await publicReader(Booking).list();
    assert.equal(shown.length, 1);
    assert.ok(!("ownerId" in shown[0]));

    // 會員拿訪客資料的 id 也讀不到、改不到、刪不掉；站長也動不到會員的資料。
    const id = String(items[0]._id);
    assert.equal(await guard(Booking, alice).get(id), null);
    assert.equal(await guard(Booking, alice).update(id, { name: "改掉" }), null);
    assert.equal(await guard(Booking, alice).remove(id), false);
    const mine = await guard(Booking, alice).create({ name: "會員的", slot: "member" });
    assert.equal(await inbox.get(mine._id), null);
    assert.equal(await inbox.update(mine._id, { name: "改掉" }), null);
    assert.equal(await inbox.remove(mine._id), false);
    await guard(Booking, alice).remove(mine._id);

    // 全站每小時 4 筆：換來源也一樣，被擋下的不會寫入。
    assert.deepEqual(await from("2.2.2.2").create({ name: "a", slot: "13:00" }), { ok: true });
    assert.deepEqual(await from("3.3.3.3").create({ name: "b", slot: "14:00" }), { ok: true });
    assert.deepEqual(await from("4.4.4.4").create({ name: "c", slot: "15:00" }), { ok: false, reason: "busy" });
    assert.equal(await inbox.count(), 4);
    // 全站已滿時，不再替新的來源建立計數器。
    assert.equal(await counters.countDocuments({ _id: /^GuardTestBooking\|.*\|from\|/ }), 3);

    // 同時送出很多筆：剛好放行到上限，不多也不少。
    await reset();
    const race = await Promise.all(
      Array.from({ length: 12 }, (_, index) => from(`9.9.9.${index}`).create({ name: "搶", slot: `race-${index}` })),
    );
    assert.equal(race.filter((result) => result.ok).length, 4);
    assert.equal(await inbox.count(), 4);
    // 已經被擋的來源一直送，不會擠掉別人的名額，也不會寫入。
    await reset();
    await from("6.6.6.6").create({ name: "a", slot: "f-1" });
    await from("6.6.6.6").create({ name: "a", slot: "f-2" });
    const flood = Promise.all(Array.from({ length: 30 }, (_, index) => from("6.6.6.6").create({ name: "灌", slot: `flood-${index}` })));
    assert.deepEqual(await from("7.7.7.7").create({ name: "正常人", slot: "f-3" }), { ok: true });
    assert.ok((await flood).every((result) => result.reason === "sender"));
    assert.equal(await inbox.count(), 3);

    // 總筆數 5 筆：滿了就不能再新增，站長刪除後才恢復。
    await counters.deleteMany({ _id: /^GuardTestBooking\|/ });
    assert.deepEqual(await from("8.8.8.1").create({ name: "a", slot: "t-1" }), { ok: true });
    assert.deepEqual(await from("8.8.8.2").create({ name: "a", slot: "t-2" }), { ok: true });
    assert.deepEqual(await from("8.8.8.3").create({ name: "a", slot: "t-3" }), { ok: false, reason: "full" });
    assert.equal(await inbox.count(), 5);

    // 新增後的檢查出錯時，剛新增的那一筆會被刪掉。
    await reset();
    const realCount = Booking.countDocuments;
    let calls = 0;
    Booking.countDocuments = function (...args) {
      if (++calls === 2) throw new Error("模擬資料庫出錯");
      return realCount.apply(this, args);
    };
    try {
      await assert.rejects(from("8.8.8.4").create({ name: "a", slot: "err" }), /模擬資料庫出錯/);
    } finally {
      Booking.countDocuments = realCount;
    }
    assert.equal(await inbox.count(), 0);

    await reset();
    delete process.env.OWNER_EMAILS;
  });

  it("無效 id 不會拋錯", async () => {
    assert.equal(await guard(Item, alice).get("not-an-id"), null);
    assert.equal(await guard(Item, alice).get({ $ne: null }), null);
  });
});
