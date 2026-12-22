import { AsyncLocalStorage } from "node:async_hooks";
import mongoose from "mongoose";
import { connectDb } from "./connect.js";

/**
 * 統一權限檢查層（模擬 RLS）。
 *
 * 1. defineModel() 建立的 model 一律帶 ownerId，且「直接呼叫」會被擋下並拋錯。
 * 2. guard(Model, session) 會自動把每次讀寫限制在登入者自己的資料。
 * 3. publicReader(Model) 只能讀取符合公開條件的資料，條件寫在 defineModel() 的 publicWhen。
 *
 * 執行中的操作會記住自己的範圍；查詢條件沒有包含這個範圍時，一樣會被擋下。
 */
// 放在 globalThis：開發模式重新載入這個檔案時，新舊 model 才會共用同一份狀態。
const scopeStorage = (globalThis.__guardScope ??= new AsyncLocalStorage());
const PUBLIC_WHEN = Symbol.for("guard.publicWhen");
const DEFINITION = Symbol.for("guard.definition");

const FILTER_HOOKS = [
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
  "distinct",
];

// 會略過 Mongoose hook 的入口，直接在 model 上擋下。
const BLOCKED_STATICS = [
  "aggregate",
  "bulkSave",
  "bulkWrite",
  "estimatedDocumentCount",
  "insertMany",
  "watch",
  "where",
  "$where",
];
const CHECKED_STATICS = [...FILTER_HOOKS, "findById", "findByIdAndUpdate", "findByIdAndDelete", "exists"];

export class GuardError extends Error {
  constructor(message) {
    super(message);
    this.name = "GuardError";
  }
}

const directAccess = () => new GuardError("禁止直接存取 model，請改用 guard(Model, session)");

function assertScope(values) {
  const scope = scopeStorage.getStore();
  if (!scope || Object.entries(scope).some(([key, value]) => values?.[key] !== value)) throw directAccess();
}

function assertOptions(args) {
  if (!scopeStorage.getStore()) throw directAccess();
  if (args.some((arg) => arg && typeof arg === "object" && arg.middleware !== undefined)) {
    throw new GuardError("不可關閉權限檢查");
  }
}

function lock(target, names, check) {
  for (const name of names) {
    const original = target[name];
    if (typeof original !== "function") continue;
    Object.defineProperty(target, name, {
      configurable: true,
      writable: true,
      value(...args) {
        check(args);
        return original.apply(this, args);
      },
    });
  }
}

const describe = (definition, options) =>
  JSON.stringify([definition, options], (_, value) =>
    typeof value === "function" || value instanceof RegExp ? String(value) : value,
  );

/**
 * publicWhen：選填，例如 { published: true }。設定後才能用 publicReader() 公開讀取符合條件的資料。
 */
export function defineModel(name, definition, { publicWhen } = {}) {
  const signature = describe(definition, { publicWhen });
  const existing = mongoose.models[name];
  if (existing) {
    if (existing[DEFINITION] === signature || process.env.NODE_ENV === "production") return existing;
    // 開發時改了欄位：移除舊的 model 再重新建立，不必重啟伺服器。
    mongoose.deleteModel(name);
  }

  const schema = new mongoose.Schema(
    {
      ...definition,
      ownerId: { type: String, required: true, immutable: true, index: true },
    },
    { timestamps: true, strict: "throw", strictQuery: "throw" },
  );

  schema.pre(FILTER_HOOKS, { query: true, document: false }, function () {
    assertScope(this.getFilter());
  });
  schema.pre(["save", "updateOne", "deleteOne"], { query: false, document: true }, function () {
    assertScope(this);
  });
  schema.pre(["insertMany", "bulkWrite", "estimatedDocumentCount", "aggregate"], () => {
    throw directAccess();
  });

  const Model = mongoose.model(name, schema);
  Model[DEFINITION] = signature;
  Model[PUBLIC_WHEN] = publicWhen;
  lock(Model, BLOCKED_STATICS, () => {
    throw directAccess();
  });
  lock(Model, CHECKED_STATICS, assertOptions);
  lock(Model.prototype, ["save", "updateOne", "deleteOne"], assertOptions);
  return Model;
}

const isId = (value) => value instanceof mongoose.Types.ObjectId;

const isPlain = (value) =>
  value === null ||
  ["string", "number", "boolean"].includes(typeof value) ||
  value instanceof Date ||
  isId(value);

// 只接受單純的值與單純值的陣列，擋掉 { $ne: null } 這類查詢運算子注入。
function plainFields(input, { allowArray = false } = {}) {
  const output = {};
  for (const [key, value] of Object.entries(input ?? {})) {
    if (key.startsWith("$") || key.includes(".")) throw new GuardError(`不允許的欄位：${key}`);
    if (key === "ownerId" || key === "_id") throw new GuardError(`不可指定 ${key}`);
    if (!isPlain(value) && !(allowArray && Array.isArray(value) && value.every(isPlain))) {
      throw new GuardError(`欄位 ${key} 只接受單純的值`);
    }
    output[key] = value;
  }
  return output;
}

function assertGuarded(Model) {
  if (!Model?.[DEFINITION]) throw new GuardError("model 必須用 defineModel() 建立");
}

const idFilter = (id) => {
  if (isId(id)) return { _id: id };
  return typeof id === "string" && mongoose.isValidObjectId(id) ? { _id: id } : null;
};

// guard 與 publicReader 共用的讀取方法；scope 永遠最後合併，不會被外部條件覆蓋。
function reader(Model, scope, projection) {
  const run = async (operation) => {
    await connectDb();
    return scopeStorage.run(scope, operation);
  };

  const fetchPage = async ({ filter, sort = { createdAt: -1 }, limit = 50, page = 1 } = {}) => {
    const where = { ...plainFields(filter), ...scope };
    const size = Math.min(Math.max(Math.trunc(Number(limit)) || 50, 1), 100);
    const index = Math.max(Math.trunc(Number(page)) || 1, 1);
    // 加上 _id 排序，換頁時才不會漏掉或重複。
    const items = await run(() =>
      Model.find(where, projection)
        .sort({ ...sort, _id: -1 })
        .skip((index - 1) * size)
        .limit(size + 1)
        .lean()
        .exec(),
    );
    return { items: items.slice(0, size), hasMore: items.length > size };
  };

  return {
    run,
    methods: {
      // 一次最多 100 筆。算筆數或合計請用 count()、sum()；需要更多資料請用 listPage()。
      list: async (options) => {
        const { items, hasMore } = await fetchPage({ ...options, page: 1 });
        if (hasMore) console.warn(`${Model.modelName}.list() 還有更多資料沒有回傳，請改用 listPage()`);
        return items;
      },
      // 回傳 { items, hasMore }；page 從 1 開始。
      listPage: fetchPage,
      get: async (id) => {
        const byId = idFilter(id);
        return byId ? run(() => Model.findOne({ ...byId, ...scope }, projection).lean().exec()) : null;
      },
      count: async (filter) => {
        const where = { ...plainFields(filter), ...scope };
        return run(() => Model.countDocuments(where).exec());
      },
    },
  };
}

export function guard(Model, session) {
  assertGuarded(Model);
  const ownerId = session?.user?.id;
  if (typeof ownerId !== "string" || !ownerId) throw new GuardError("尚未登入");

  const scope = { ownerId };
  const { run, methods } = reader(Model, scope);

  return {
    ...methods,
    // 合計所有符合條件的資料，不受 100 筆限制。
    sum: async (field, filter) => {
      if (Model.schema.path(field)?.instance !== "Number") throw new GuardError(`${field} 不是數字欄位`);
      const where = { ...plainFields(filter), ...scope };
      return run(async () => {
        let total = 0;
        for await (const item of Model.find(where, { [field]: 1 }).lean().cursor()) total += item[field] ?? 0;
        return total;
      });
    },
    create: async (data) => {
      const fields = { ...plainFields(data, { allowArray: true }), ...scope };
      return run(async () => (await new Model(fields).save()).toObject());
    },
    update: async (id, data) => {
      const byId = idFilter(id);
      const $set = plainFields(data, { allowArray: true });
      if (!byId) return null;
      return run(() =>
        Model.findOneAndUpdate(
          { ...byId, ...scope },
          { $set },
          { returnDocument: "after", runValidators: true },
        )
          .lean()
          .exec(),
      );
    },
    remove: async (id) => {
      const byId = idFilter(id);
      if (!byId) return false;
      const result = await run(() => Model.deleteOne({ ...byId, ...scope }).exec());
      return result.deletedCount === 1;
    },
  };
}

// 給未登入訪客或其他會員讀取公開內容；只能讀，而且不會回傳 ownerId。
export function publicReader(Model) {
  assertGuarded(Model);
  const publicWhen = Model[PUBLIC_WHEN];
  if (!publicWhen || Object.keys(plainFields(publicWhen)).length === 0) {
    throw new GuardError("這個 model 沒有設定 publicWhen，不能公開讀取");
  }
  return reader(Model, { ...publicWhen }, { ownerId: 0 }).methods;
}
