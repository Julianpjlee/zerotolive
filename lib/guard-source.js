// 由 template/lib/db 同步而來，執行 npm run sync:guard 更新，請勿手動修改。
export const CONNECT_SOURCE = `import mongoose from "mongoose";

// 快取連線：serverless 會重複載入模組，M0 免費叢集最多只有 500 條連線。
const cache = (globalThis.__mongoose ??= { promise: null });

export function connectDb() {
  if (!cache.promise) {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error("缺少環境變數 MONGODB_URI");
    cache.promise = mongoose
      .connect(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 })
      .catch((error) => {
        cache.promise = null;
        throw error;
      });
  }
  return cache.promise;
}
`;
export const GUARD_SOURCE = `import { AsyncLocalStorage } from "node:async_hooks";
import mongoose from "mongoose";
import { connectDb } from "./connect.js";

/**
 * 統一權限檢查層（模擬 RLS）。
 *
 * 1. defineModel() 建立的 model 一律帶 ownerId，且「直接呼叫」會被擋下並拋錯。
 * 2. 唯一合法入口是 guard(Model, session)，它會自動把每次讀寫限制在登入者自己的資料。
 */
const insideGuard = new AsyncLocalStorage();

const QUERY_HOOKS = [
  "find",
  "findOne",
  "findOneAndUpdate",
  "findOneAndDelete",
  "findOneAndReplace",
  "replaceOne",
  "updateOne",
  "updateMany",
  "deleteOne",
  "deleteMany",
  "countDocuments",
  "estimatedDocumentCount",
  "distinct",
];

export class GuardError extends Error {
  constructor(message) {
    super(message);
    this.name = "GuardError";
  }
}

function assertInsideGuard() {
  if (!insideGuard.getStore()) {
    throw new GuardError("禁止直接存取 model，請改用 guard(Model, session)");
  }
}

export function defineModel(name, definition) {
  if (mongoose.models[name]) return mongoose.models[name];

  const schema = new mongoose.Schema(
    {
      ...definition,
      ownerId: { type: String, required: true, immutable: true, index: true },
    },
    { timestamps: true, strict: "throw", strictQuery: "throw" },
  );

  schema.pre(QUERY_HOOKS, { query: true, document: false }, assertInsideGuard);
  schema.pre(["save", "updateOne", "deleteOne"], { query: false, document: true }, assertInsideGuard);
  schema.pre(["insertMany", "bulkWrite"], assertInsideGuard);
  schema.pre("aggregate", assertInsideGuard);

  return mongoose.model(name, schema);
}

// 只接受單純的值，擋掉 { $ne: null } 這類查詢運算子注入。
function plainFields(input = {}) {
  const output = {};
  for (const [key, value] of Object.entries(input)) {
    if (key.startsWith("$") || key.includes(".")) throw new GuardError(\`不允許的欄位：\${key}\`);
    if (key === "ownerId" || key === "_id") throw new GuardError(\`不可指定 \${key}\`);
    const isPlain =
      value === null ||
      ["string", "number", "boolean"].includes(typeof value) ||
      value instanceof Date ||
      value instanceof mongoose.Types.ObjectId;
    if (!isPlain) throw new GuardError(\`欄位 \${key} 只接受單純的值\`);
    output[key] = value;
  }
  return output;
}

export function guard(Model, session) {
  const ownerId = session?.user?.id;
  if (typeof ownerId !== "string" || !ownerId) throw new GuardError("尚未登入");

  const run = async (operation) => {
    await connectDb();
    return insideGuard.run(true, operation);
  };

  const byId = (id) => {
    if (!mongoose.isValidObjectId(id) || typeof id === "object") return null;
    return { _id: id, ownerId };
  };

  return {
    list: ({ filter, sort = { createdAt: -1 }, limit = 50 } = {}) => {
      const where = { ...plainFields(filter), ownerId };
      const max = Math.min(Math.max(Number(limit) || 50, 1), 100);
      return run(() => Model.find(where).sort(sort).limit(max).lean().exec());
    },
    get: async (id) => {
      const where = byId(id);
      return where ? run(() => Model.findOne(where).lean().exec()) : null;
    },
    count: (filter) => {
      const where = { ...plainFields(filter), ownerId };
      return run(() => Model.countDocuments(where).exec());
    },
    create: (data) => {
      const fields = { ...plainFields(data), ownerId };
      return run(async () => (await Model.create(fields)).toObject());
    },
    update: async (id, data) => {
      const where = byId(id);
      if (!where) return null;
      const $set = plainFields(data);
      return run(() =>
        Model.findOneAndUpdate(where, { $set }, { returnDocument: "after", runValidators: true })
          .lean()
          .exec(),
      );
    },
    remove: async (id) => {
      const where = byId(id);
      if (!where) return false;
      const result = await run(() => Model.deleteOne(where).exec());
      return result.deletedCount === 1;
    },
  };
}
`;
