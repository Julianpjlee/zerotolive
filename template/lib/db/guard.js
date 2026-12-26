import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { connectDb } from "./connect.js";

/**
 * 統一權限檢查層（模擬 RLS）。
 *
 * 1. defineModel() 建立的 model 一律帶 ownerId，且「直接呼叫」會被擋下並拋錯。
 * 2. guard(Model, session) 會自動把每次讀寫限制在登入者自己的資料。
 * 3. publicReader(Model) 只能讀取符合公開條件的資料，條件寫在 defineModel() 的 publicWhen。
 * 4. updateVerified(Model) 給驗證過簽章的第三方通知更新單筆資料，要先在 defineModel() 設定 verifiedKey。
 * 5. publicWriter(Model) 讓未登入的訪客新增一筆（預約、留言、聯絡表單），不能讀、改、刪，而且有數量上限；
 *    要先在 defineModel() 設定 publicWrite。這些資料只有站長能用 ownerInbox(Model, session) 讀取。
 *
 * 執行中的操作會記住自己的範圍；查詢條件沒有包含這個範圍時，一樣會被擋下。
 *
 * 這一層防止寫程式時漏加條件，不能阻擋刻意繞過的程式碼，
 * 例如 Model.collection、Model.db 或 mongoose.connection，請不要使用。
 */
// 放在 globalThis：開發模式重新載入這個檔案時，新舊 model 才會共用同一份狀態。
const scopeStorage = (globalThis.__guardScope ??= new AsyncLocalStorage());
const PUBLIC_WHEN = Symbol.for("guard.publicWhen");
const VERIFIED_KEY = Symbol.for("guard.verifiedKey");
const PUBLIC_WRITE = Symbol.for("guard.publicWrite");
const GUARDED = Symbol.for("guard.guarded");
// 訪客送出的資料沒有登入者，統一掛在這個固定的擁有者底下。它不是合法的會員 id。
const PUBLIC_OWNER = "public:inbox";
const HOUR_MS = 3_600_000;
const PUBLIC_WRITE_DEFAULTS = { perSenderPerHour: 5, perHour: 100, total: 5000 };
const PUBLIC_TEXT_MAX = 2000;
// 訪客資料最多能占用的空間（以最壞情況估算）。免費資料庫只有 512MB，其餘留給會員與其他資料。
const PUBLIC_BYTES_MAX = 50 * 1024 * 1024;
const UNSAFE_KEYS = ["__proto__", "constructor", "prototype"];
const COUNTERS = "guard_counters";
const INDEX_RETRY = Symbol.for("guard.indexRetry");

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
  "discriminator",
  "estimatedDocumentCount",
  "hydrate",
  "insertMany",
  "watch",
  "where",
  "$where",
];
const CHECKED_STATICS = [
  ...FILTER_HOOKS,
  "create",
  "exists",
  "findById",
  "findByIdAndDelete",
  "findByIdAndUpdate",
  "insertOne",
];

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

// 檢查 publicWrite 的設定。訪客只能填清單裡的欄位，而且每一欄都要有明確的大小上限。
function publicWriteRules(definition, { fields, ...limits }, publicWhen, verifiedKey) {
  if (!Array.isArray(fields) || fields.length === 0) throw new GuardError("publicWrite 必須列出訪客可以填的欄位（fields）");
  let bytes = 200; // 每筆資料固定的開銷：_id、ownerId、時間戳記。
  for (const field of fields) {
    const spec = typeof field === "string" && Object.hasOwn(definition, field) ? definition[field] : undefined;
    const type = spec?.type ?? spec;
    if (!spec || field === "ownerId" || UNSAFE_KEYS.includes(field)) {
      throw new GuardError(`publicWrite 的欄位不存在或不可使用：${field}`);
    }
    if (type === String) {
      if (!(Number.isInteger(spec.maxlength) && spec.maxlength >= 1 && spec.maxlength <= PUBLIC_TEXT_MAX)) {
        throw new GuardError(`訪客可填的文字欄位 ${field} 必須設定 maxlength（直接寫數字，最多 ${PUBLIC_TEXT_MAX}）`);
      }
      bytes += spec.maxlength * 3; // maxlength 算的是字數，中文一個字占 3 bytes。
    } else if (type === Number) {
      if (!(Number.isFinite(spec.min) && Number.isFinite(spec.max))) {
        throw new GuardError(`訪客可填的數字欄位 ${field} 必須設定 min 與 max（直接寫數字）`);
      }
      bytes += 16;
    } else if ([Boolean, Date].includes(type)) {
      bytes += 16;
    } else {
      throw new GuardError(`訪客可填的欄位 ${field} 只能是文字、數字、布林或日期`);
    }
    bytes += field.length * 3 + 8;
    // 訪客不能自己把資料變成公開：決定公開與否的欄位要由站長修改。
    if (publicWhen && Object.hasOwn(publicWhen, field)) throw new GuardError(`${field} 決定資料是否公開，不能讓訪客填`);
    // 第三方通知靠這個欄位找到資料，訪客不能預先建立指定編號的資料。
    if (field === verifiedKey) throw new GuardError(`${field} 是 verifiedKey，不能讓訪客填`);
  }
  const rules = { fields: [...fields] };
  for (const [key, fallback] of Object.entries(PUBLIC_WRITE_DEFAULTS)) {
    const value = limits[key] ?? fallback;
    const max = key === "total" ? 100_000 : 10_000;
    if (!Number.isInteger(value) || value < 1 || value > max) throw new GuardError(`publicWrite 的 ${key} 必須是 1 到 ${max} 的整數`);
    rules[key] = value;
  }
  if (rules.perSenderPerHour > rules.perHour) throw new GuardError("publicWrite 的 perSenderPerHour 不能大於 perHour");
  // 訪客剛送出的資料不能一開始就符合公開條件，否則不必站長審核就公開了。
  if (publicWhen) {
    const initial = (field) => {
      const value = definition[field]?.default;
      return typeof value === "function" ? value() : value;
    };
    if (Object.entries(publicWhen).every(([field, value]) => initial(field) === value)) {
      throw new GuardError("訪客送出的資料一開始就符合 publicWhen，請把預設值改成不公開");
    }
  }
  const unknown = Object.keys(limits).filter((key) => !Object.hasOwn(PUBLIC_WRITE_DEFAULTS, key));
  if (unknown.length > 0) throw new GuardError(`publicWrite 沒有這個設定：${unknown.join("、")}`);
  if (bytes * rules.total > PUBLIC_BYTES_MAX) {
    throw new GuardError("publicWrite 的欄位長度乘上 total 超過 50MB，請調低 maxlength 或 total");
  }
  return rules;
}

/**
 * publicWrite：選填，例如 { fields: ["name", "phone"] }。設定後才能用 publicWriter() 讓訪客新增資料。
 *   可另外調整上限：perSenderPerHour（同一來源每小時，預設 5）、perHour（全站每小時，預設 100）、total（總筆數，預設 5000）。
 * publicWhen：選填，例如 { published: true }。設定後才能用 publicReader() 公開讀取符合條件的資料。
 * verifiedKey：選填，例如 "orderNo"。值不重複的欄位，設定後才能用 updateVerified() 更新。
 */
export function defineModel(name, definition, { publicWhen, verifiedKey, publicWrite } = {}) {
  if (verifiedKey && !definition[verifiedKey]?.unique) throw new GuardError(`${verifiedKey} 必須設定 unique: true`);
  // 這個集合是權限層自己的計數器，業務資料不能放進去。
  if ([name, mongoose.pluralize()?.(name)].includes(COUNTERS)) throw new GuardError(`model 不能取名為 ${name}`);
  const writeRules = publicWrite && publicWriteRules(definition, publicWrite, publicWhen, verifiedKey);
  if (mongoose.models[name] && process.env.NODE_ENV === "production") return mongoose.models[name];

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

  // 開發時存檔會重新執行這裡：直接覆蓋舊的 model，修改欄位後不必重啟伺服器。
  // 不要改用 deleteModel()，否則先載入的頁面會拿到連不上資料庫的舊 model。
  const Model = mongoose.model(name, schema, undefined, { overwriteModels: true });
  Model[GUARDED] = true;
  Model[PUBLIC_WHEN] = publicWhen;
  Model[VERIFIED_KEY] = verifiedKey;
  Model[PUBLIC_WRITE] = writeRules;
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
    if (key.startsWith("$") || key.includes(".") || UNSAFE_KEYS.includes(key)) throw new GuardError(`不允許的欄位：${key}`);
    if (key === "ownerId" || key === "_id") throw new GuardError(`不可指定 ${key}`);
    if (!isPlain(value) && !(allowArray && Array.isArray(value) && value.every(isPlain))) {
      throw new GuardError(`欄位 ${key} 只接受單純的值`);
    }
    output[key] = value;
  }
  return output;
}

function assertGuarded(Model) {
  if (!Model?.[GUARDED]) throw new GuardError("model 必須用 defineModel() 建立");
}

const hasField = (Model, field) => Object.hasOwn(Model.schema.paths, field);

// 公開讀取時，不回傳的欄位（ownerId 與 select: false）也不能拿來篩選或排序，否則可以一次一次猜出內容。
function isHidden(Model, field, projection) {
  if (!projection) return false;
  const path = Model.schema.path(field);
  // 陣列欄位的 select: false 也可能寫在元素上，例如 [{ type: String, select: false }]。
  const element = path.embeddedSchemaType ?? path.caster;
  return projection[field] === 0 || path.options.select === false || element?.options?.select === false;
}

// 查詢條件只能使用 model 裡有的欄位，打錯字時會拋錯，不會變成沒有條件。
function filterFields(Model, filter, projection) {
  const fields = plainFields(filter);
  for (const field of Object.keys(fields)) {
    if (!hasField(Model, field)) throw new GuardError(`沒有這個欄位：${field}`);
    if (isHidden(Model, field, projection)) throw new GuardError(`不可用 ${field} 篩選`);
  }
  return fields;
}

const INDEX_RETRY_MS = 30_000;
const INDEX_HINTS = {
  11000: "unique 欄位已有重複的資料，請先清除重複的資料",
  85: "資料庫裡有同名但設定不同的舊索引，請到 Atlas 的 Indexes 刪除舊索引",
  86: "資料庫裡有同名但設定不同的舊索引，請到 Atlas 的 Indexes 刪除舊索引",
};

// 連線並等索引建好。全新的資料庫若沒等，同時寫入的重複資料會讓 unique 索引建不起來，之後也不會再擋重複。
// 索引建不起來時，這個 model 的讀寫都會拋錯，直到問題排除；每 30 秒才重試一次，避免每個請求都重建索引。
async function ready(Model) {
  await connectDb();
  try {
    await Model.init();
  } catch (cause) {
    if (!Model[INDEX_RETRY]) {
      Model[INDEX_RETRY] = setTimeout(() => {
        Model[INDEX_RETRY] = undefined;
        Model.$init = undefined;
      }, INDEX_RETRY_MS);
      Model[INDEX_RETRY].unref?.();
    }
    const hint = INDEX_HINTS[cause?.code];
    if (!hint) throw cause; // 連線逾時、權限不足等其他錯誤，維持原本的訊息。
    const error = new GuardError(`${Model.modelName} 的索引建立失敗：${hint}`);
    error.cause = cause;
    throw error;
  }
}

function sortFields(Model, sort, projection) {
  const fields = {};
  for (const [field, direction] of Object.entries(sort)) {
    if (!hasField(Model, field) || isHidden(Model, field, projection)) throw new GuardError(`不可用 ${field} 排序`);
    if (direction !== 1 && direction !== -1) throw new GuardError("排序方向只能是 1 或 -1");
    fields[field] = direction;
  }
  // 最後固定用 _id 排序，換頁時才不會漏掉或重複。
  return "_id" in fields ? fields : { ...fields, _id: -1 };
}

const idFilter = (id) => {
  if (isId(id)) return { _id: id };
  return typeof id === "string" && mongoose.isValidObjectId(id) ? { _id: id } : null;
};

// guard 與 publicReader 共用的讀取方法；scope 永遠最後合併，不會被外部條件覆蓋。
function reader(Model, scope, projection) {
  const run = async (operation) => {
    await ready(Model);
    return scopeStorage.run(scope, operation);
  };

  const fetchPage = async ({ filter, sort = { createdAt: -1 }, limit = 50, page = 1 } = {}) => {
    const where = { ...filterFields(Model, filter, projection), ...scope };
    const order = sortFields(Model, sort, projection);
    const size = Math.min(Math.max(Math.trunc(Number(limit)) || 50, 1), 100);
    const index = Math.max(Math.trunc(Number(page)) || 1, 1);
    const items = await run(() =>
      Model.find(where, projection)
        .sort(order)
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
        const where = { ...filterFields(Model, filter, projection), ...scope };
        return run(() => Model.countDocuments(where).exec());
      },
    },
  };
}

// create() 與 update() 只接受單純的值與單純值的陣列；巢狀物件請拆成多個欄位或另一個 model。
export function guard(Model, session) {
  assertGuarded(Model);
  const ownerId = session?.user?.id;
  if (typeof ownerId !== "string" || !ownerId || ownerId === PUBLIC_OWNER) throw new GuardError("尚未登入");

  const scope = { ownerId };
  const { run, methods } = reader(Model, scope);

  return {
    ...methods,
    // 合計所有符合條件的資料，不受 100 筆限制。
    sum: async (field, filter) => {
      if (!hasField(Model, field) || field.includes(".") || Model.schema.path(field).instance !== "Number") {
        throw new GuardError(`${field} 不是可以合計的數字欄位`);
      }
      const where = { ...filterFields(Model, filter), ...scope };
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

// 給第三方通知（例如付款結果）使用，因為通知沒有登入者。呼叫前一定要先驗證簽章。
// 只會更新一筆完全符合 match 的資料，不回傳內容。沒有符合時回傳 false，
// 所以把目前狀態放進 match，同一則通知重複送達也只會生效一次。
export async function updateVerified(Model, match, data) {
  assertGuarded(Model);
  const key = Model[VERIFIED_KEY];
  if (!key) throw new GuardError("這個 model 沒有設定 verifiedKey");
  const scope = filterFields(Model, match);
  if (typeof scope[key] !== "string" || !scope[key]) throw new GuardError(`match 必須包含 ${key}`);
  const $set = plainFields(data, { allowArray: true });
  const immutable = Object.values(Model.schema.paths).filter((path) => path.options.immutable).map((path) => path.path);
  for (const field of Object.keys($set)) {
    if ([key, ...immutable].some((path) => path === field || path.startsWith(`${field}.`))) {
      throw new GuardError(`不可修改 ${field}`);
    }
  }
  await ready(Model);
  const result = await scopeStorage.run(scope, () => Model.updateOne(scope, { $set }, { runValidators: true }).exec());
  return result.matchedCount === 1;
}

// 站長的信箱寫在環境變數 OWNER_EMAILS（多個用逗號分開）。沒有設定時，沒有人是站長。
// 信箱必須已經驗證，否則別人可以用站長的信箱註冊一個還沒驗證的帳號來冒充。
// 只接受一般的英數符號：有些特殊字母轉成小寫後會變成英文字母，不能讓它們冒充。
export function isOwner(session) {
  const email = session?.user?.email;
  if (typeof email !== "string" || session.user.emailVerified !== true) return false;
  if (!/^[\x21-\x7e]+$/.test(email)) return false;
  const owners = (process.env.OWNER_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return owners.includes(email.toLowerCase());
}

// IPv6 的使用者通常拿到一整段位址（/64），換位址不用成本，所以同一段視為同一個來源。
function senderGroup(sender) {
  if (!sender.includes(":") || sender.includes(".")) return sender;
  const [head, tail = ""] = sender.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = sender.includes("::")
    ? [...left, ...Array(Math.max(8 - left.length - right.length, 0)).fill("0"), ...right]
    : left;
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

// 權限層自己的計數器，只記「這個小時用了幾個名額」，不是業務資料。
// 兩小時後由資料庫自動清除，所以來源的雜湊不會長期保存。
let countersReady;
async function counterCollection() {
  const collection = mongoose.connection.collection(COUNTERS);
  countersReady ??= collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch((error) => {
    countersReady = undefined;
    throw error;
  });
  await countersReady;
  return collection;
}

/**
 * 讓未登入的訪客新增一筆資料，例如預約、留言、聯絡表單。只能新增，不能讀取、修改或刪除。
 * sender 是分辨來源用的字串，請傳入 lib/sender.js 的 senderAddress()。
 *
 * create() 回傳 { ok: true }，或 { ok: false, reason }：
 *   "invalid"   內容不符合欄位規則（必填、長度、格式）
 *   "sender"    同一來源這個小時送太多次
 *   "busy"      全站這個小時收到太多筆
 *   "full"      總筆數已滿，站長要先刪除舊資料
 *   "duplicate" unique 欄位的值已經有人用了（例如同一個時段）
 * 傳入清單以外的欄位，或不是單純的值，會直接拋錯。
 *
 * 做法是先拿名額、再新增：被擋下的請求不會寫入資料，也不會占用別人的名額。
 * 只要內容合規則就會用掉一個名額，重複的值也算，所以沒辦法用它不限次數地試探哪些值已經存在。
 * 已知限制：有人換很多來源時，可以把全站每小時的名額用完，其他訪客要等下一個小時；資料庫不會被塞滿。
 */
export function publicWriter(Model, { sender } = {}) {
  assertGuarded(Model);
  const rules = Model[PUBLIC_WRITE];
  if (!rules) throw new GuardError("這個 model 沒有設定 publicWrite，不能讓訪客新增");
  if (typeof sender !== "string" || !sender) throw new GuardError("publicWriter() 需要 sender");

  const scope = { ownerId: PUBLIC_OWNER };
  return {
    create: async (data) => {
      const fields = plainFields(data);
      for (const key of Object.keys(fields)) {
        if (!rules.fields.includes(key)) throw new GuardError(`訪客不可填寫欄位：${key}`);
      }
      const hour = Math.floor(Date.now() / HOUR_MS);
      const prefix = `${Model.modelName}|${hour}`;
      const senderKey = createHash("sha256").update(`${prefix}|${senderGroup(sender)}`).digest("hex").slice(0, 32);

      await ready(Model);
      return scopeStorage.run(scope, async () => {
        // 1. 先檢查內容。不合規則的不占名額，也不寫入資料庫。
        const doc = new Model({ ...fields, ...scope });
        try {
          await doc.validate();
        } catch (error) {
          if (error?.name === "ValidationError") return { ok: false, reason: "invalid" };
          throw error;
        }

        // 2. 拿名額。「加一並讀回」在資料庫裡一次完成，同時送出很多筆也不會多放。
        const counters = await counterCollection();
        const expiresAt = new Date((hour + 2) * HOUR_MS);
        const take = async (_id) => {
          const counter = await counters.findOneAndUpdate(
            { _id },
            { $inc: { n: 1 }, $setOnInsert: { expiresAt } },
            { upsert: true, returnDocument: "after" },
          );
          return counter.n;
        };
        // 全站已滿時不再替新的來源建立計數器，計數器的數量大約不超過 perHour 加上同時送出的請求數。
        const used = await counters.findOne({ _id: `${prefix}|all` });
        if ((used?.n ?? 0) >= rules.perHour) return { ok: false, reason: "busy" };
        if ((await take(`${prefix}|from|${senderKey}`)) > rules.perSenderPerHour) return { ok: false, reason: "sender" };
        if ((await take(`${prefix}|all`)) > rules.perHour) return { ok: false, reason: "busy" };
        if ((await Model.countDocuments(scope).exec()) >= rules.total) return { ok: false, reason: "full" };

        // 3. 拿到名額才新增。之後任何一步出錯，都把剛新增的那一筆刪掉。
        let created;
        try {
          created = await doc.save();
          if ((await Model.countDocuments(scope).exec()) > rules.total) {
            await Model.deleteOne({ _id: created._id, ...scope }).exec();
            return { ok: false, reason: "full" };
          }
          return { ok: true };
        } catch (error) {
          if (created) await Model.deleteOne({ _id: created._id, ...scope }).exec().catch(() => {});
          if (error?.code === 11000) return { ok: false, reason: "duplicate" };
          throw error;
        }
      });
    },
  };
}

// 給站長讀取、處理訪客送出的資料。不是站長會拋錯，頁面請先用 isOwner(session) 判斷。
// list()、listPage()、get()、count() 的用法與 guard() 相同；update() 與 remove() 一次處理一筆。
export function ownerInbox(Model, session) {
  assertGuarded(Model);
  if (!Model[PUBLIC_WRITE]) throw new GuardError("這個 model 沒有設定 publicWrite");
  if (!isOwner(session)) throw new GuardError("只有站長可以讀取訪客送出的資料");

  const scope = { ownerId: PUBLIC_OWNER };
  const { run, methods } = reader(Model, scope, { ownerId: 0 });
  return {
    ...methods,
    update: async (id, data) => {
      const byId = idFilter(id);
      const $set = plainFields(data);
      if (!byId) return null;
      return run(() =>
        Model.findOneAndUpdate(
          { ...byId, ...scope },
          { $set },
          { returnDocument: "after", runValidators: true, projection: { ownerId: 0 } },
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
