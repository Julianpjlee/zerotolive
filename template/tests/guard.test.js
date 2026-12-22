import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { guard, GuardError } from "../lib/db/guard.js";
import { Project } from "../lib/db/models/project.js";

const alice = { user: { id: "alice" } };
const bob = { user: { id: "bob" } };

describe("繞過權限層會被擋下（不需要資料庫）", () => {
  const directCalls = {
    find: () => Project.find(),
    findOne: () => Project.findOne(),
    findById: () => Project.findById(new mongoose.Types.ObjectId()),
    findOneAndUpdate: () => Project.findOneAndUpdate({}, { name: "x" }),
    findOneAndDelete: () => Project.findOneAndDelete({}),
    findOneAndReplace: () => Project.findOneAndReplace({}, { name: "x", ownerId: "x" }),
    replaceOne: () => Project.replaceOne({}, { name: "x", ownerId: "x" }),
    updateOne: () => Project.updateOne({}, { name: "x" }),
    updateMany: () => Project.updateMany({}, { name: "x" }),
    deleteOne: () => Project.deleteOne({}),
    deleteMany: () => Project.deleteMany({}),
    countDocuments: () => Project.countDocuments(),
    estimatedDocumentCount: () => Project.estimatedDocumentCount(),
    distinct: () => Project.distinct("name"),
    aggregate: () => Project.aggregate([{ $match: {} }]),
    create: () => Project.create({ name: "x", ownerId: "x" }),
    save: () => new Project({ name: "x", ownerId: "x" }).save(),
    insertMany: () => Project.insertMany([{ name: "x", ownerId: "x" }]),
    bulkWrite: () => Project.bulkWrite([{ deleteMany: { filter: {} } }]),
    documentDeleteOne: () => new Project({ name: "x", ownerId: "x" }).deleteOne(),
    documentUpdateOne: () => new Project({ name: "x", ownerId: "x" }).updateOne({ name: "y" }),
  };

  for (const [name, call] of Object.entries(directCalls)) {
    it(name, { timeout: 3000 }, async () => {
      await assert.rejects(async () => await call(), GuardError);
    });
  }

  it("未登入", () => {
    assert.throws(() => guard(Project, null), GuardError);
    assert.throws(() => guard(Project, { user: {} }), GuardError);
  });

  it("拒絕運算子注入與竄改擁有者", async () => {
    const projects = guard(Project, alice);
    assert.throws(() => projects.list({ filter: { name: { $ne: null } } }), GuardError);
    assert.throws(() => projects.list({ filter: { $or: [] } }), GuardError);
    assert.throws(() => projects.list({ filter: { ownerId: "bob" } }), GuardError);
    assert.throws(() => projects.create({ name: "x", ownerId: "bob" }), GuardError);
    await assert.rejects(projects.update(String(new mongoose.Types.ObjectId()), { ownerId: "bob" }), GuardError);
  });
});

describe("資料隔離（需要 TEST_MONGODB_URI）", { skip: !process.env.TEST_MONGODB_URI }, () => {
  before(async () => {
    process.env.MONGODB_URI = process.env.TEST_MONGODB_URI;
  });
  after(async () => {
    for (const session of [alice, bob]) {
      const projects = guard(Project, session);
      for (const project of await projects.list()) await projects.remove(String(project._id));
    }
    await mongoose.disconnect();
  });

  it("使用者只能讀寫自己的資料", async () => {
    const created = await guard(Project, alice).create({ name: "Alice 的專案" });
    const id = String(created._id);
    const asBob = guard(Project, bob);

    assert.equal(await asBob.get(id), null);
    assert.equal(await asBob.update(id, { name: "被竄改" }), null);
    assert.equal(await asBob.remove(id), false);
    assert.equal((await asBob.list()).length, 0);
    assert.equal(await asBob.count(), 0);

    const asAlice = guard(Project, alice);
    assert.equal((await asAlice.get(id)).name, "Alice 的專案");
    assert.equal((await asAlice.update(id, { name: "新名稱" })).name, "新名稱");
    assert.equal(await asAlice.count(), 1);
    assert.equal(await asAlice.remove(id), true);
  });

  it("無效 id 不會拋錯", async () => {
    assert.equal(await guard(Project, alice).get("not-an-id"), null);
    assert.equal(await guard(Project, alice).get({ $ne: null }), null);
  });
});
