// 自動產生，請勿手動修改。更新方式：在專案根目錄執行 node scripts/sync-guard.mjs
export const TEMPLATE_SOURCE = {
  "next.config.mjs": `const isDevelopment = process.env.NODE_ENV === "development";

// Next.js 會產生行內腳本，所以保留 'unsafe-inline'；仍可擋下外部網站的腳本。
// 加裝分析、客服、付款或影片工具時，只新增該工具官方文件列出的網域。
const contentSecurityPolicy = [
  "default-src 'self'",
  \`script-src 'self' 'unsafe-inline'\${isDevelopment ? " 'unsafe-eval'" : ""}\`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  \`connect-src 'self'\${isDevelopment ? " ws:" : ""}\`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // 開發時也能用 127.0.0.1 開啟。
  allowedDevOrigins: ["127.0.0.1"],
  // Tailwind CSS 4 需要這段設定，請勿刪除。
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
`,
  "lib/db/connect.js": `import mongoose from "mongoose";
import { databaseOptions } from "./name.js";

// 快取連線：serverless 會重複載入模組，M0 免費叢集最多只有 500 條連線。
const cache = (globalThis.__mongoose ??= { promise: null });

export function connectDb() {
  if (!cache.promise) {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error("缺少環境變數 MONGODB_URI");
    cache.promise = mongoose
      .connect(uri, { ...databaseOptions(uri), maxPoolSize: 5, serverSelectionTimeoutMS: 8000 })
      .catch((error) => {
        cache.promise = null;
        throw error;
      });
  }
  return cache.promise;
}
`,
  "lib/db/name.js": `// 連線字串裡有寫資料庫名稱時，以它為準。
const NAMED = /^mongodb(\\+srv)?:\\/\\/[^/?]+\\/[^?]/;

/**
 * 連線字串沒有寫資料庫名稱時（例如由 Vercel 自動建立的 MONGODB_URI），依環境使用不同的資料庫：
 * 正式環境用 app，預覽版用 app-preview，本機開發用 app-development。
 * 這樣同一個叢集也不會讓預覽版或本機開發動到正式資料。
 */
export function databaseOptions(uri) {
  if (NAMED.test(uri ?? "")) return {};
  const { VERCEL_ENV, NODE_ENV } = process.env;
  const stage = (VERCEL_ENV || (NODE_ENV === "production" ? "production" : "development"))
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .slice(0, 30);
  return { dbName: stage === "production" ? "app" : \`app-\${stage}\` };
}
`,
  "lib/db/guard.js": `import { AsyncLocalStorage } from "node:async_hooks";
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
      throw new GuardError(\`publicWrite 的欄位不存在或不可使用：\${field}\`);
    }
    if (type === String) {
      if (!(Number.isInteger(spec.maxlength) && spec.maxlength >= 1 && spec.maxlength <= PUBLIC_TEXT_MAX)) {
        throw new GuardError(\`訪客可填的文字欄位 \${field} 必須設定 maxlength（直接寫數字，最多 \${PUBLIC_TEXT_MAX}）\`);
      }
      bytes += spec.maxlength * 3; // maxlength 算的是字數，中文一個字占 3 bytes。
    } else if (type === Number) {
      if (!(Number.isFinite(spec.min) && Number.isFinite(spec.max))) {
        throw new GuardError(\`訪客可填的數字欄位 \${field} 必須設定 min 與 max（直接寫數字）\`);
      }
      bytes += 16;
    } else if ([Boolean, Date].includes(type)) {
      bytes += 16;
    } else {
      throw new GuardError(\`訪客可填的欄位 \${field} 只能是文字、數字、布林或日期\`);
    }
    bytes += field.length * 3 + 8;
    // 訪客不能自己把資料變成公開：決定公開與否的欄位要由站長修改。
    if (publicWhen && Object.hasOwn(publicWhen, field)) throw new GuardError(\`\${field} 決定資料是否公開，不能讓訪客填\`);
    // 第三方通知靠這個欄位找到資料，訪客不能預先建立指定編號的資料。
    if (field === verifiedKey) throw new GuardError(\`\${field} 是 verifiedKey，不能讓訪客填\`);
  }
  const rules = { fields: [...fields] };
  for (const [key, fallback] of Object.entries(PUBLIC_WRITE_DEFAULTS)) {
    const value = limits[key] ?? fallback;
    const max = key === "total" ? 100_000 : 10_000;
    if (!Number.isInteger(value) || value < 1 || value > max) throw new GuardError(\`publicWrite 的 \${key} 必須是 1 到 \${max} 的整數\`);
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
  if (unknown.length > 0) throw new GuardError(\`publicWrite 沒有這個設定：\${unknown.join("、")}\`);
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
  if (verifiedKey && !definition[verifiedKey]?.unique) throw new GuardError(\`\${verifiedKey} 必須設定 unique: true\`);
  // 這個集合是權限層自己的計數器，業務資料不能放進去。
  if ([name, mongoose.pluralize()?.(name)].includes(COUNTERS)) throw new GuardError(\`model 不能取名為 \${name}\`);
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
    if (key.startsWith("$") || key.includes(".") || UNSAFE_KEYS.includes(key)) throw new GuardError(\`不允許的欄位：\${key}\`);
    if (key === "ownerId" || key === "_id") throw new GuardError(\`不可指定 \${key}\`);
    if (!isPlain(value) && !(allowArray && Array.isArray(value) && value.every(isPlain))) {
      throw new GuardError(\`欄位 \${key} 只接受單純的值\`);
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
    if (!hasField(Model, field)) throw new GuardError(\`沒有這個欄位：\${field}\`);
    if (isHidden(Model, field, projection)) throw new GuardError(\`不可用 \${field} 篩選\`);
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
    const error = new GuardError(\`\${Model.modelName} 的索引建立失敗：\${hint}\`);
    error.cause = cause;
    throw error;
  }
}

function sortFields(Model, sort, projection) {
  const fields = {};
  for (const [field, direction] of Object.entries(sort)) {
    if (!hasField(Model, field) || isHidden(Model, field, projection)) throw new GuardError(\`不可用 \${field} 排序\`);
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
        if (hasMore) console.warn(\`\${Model.modelName}.list() 還有更多資料沒有回傳，請改用 listPage()\`);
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
        throw new GuardError(\`\${field} 不是可以合計的數字欄位\`);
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
  if (typeof scope[key] !== "string" || !scope[key]) throw new GuardError(\`match 必須包含 \${key}\`);
  const $set = plainFields(data, { allowArray: true });
  const immutable = Object.values(Model.schema.paths).filter((path) => path.options.immutable).map((path) => path.path);
  for (const field of Object.keys($set)) {
    if ([key, ...immutable].some((path) => path === field || path.startsWith(\`\${field}.\`))) {
      throw new GuardError(\`不可修改 \${field}\`);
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
  if (!/^[\\x21-\\x7e]+$/.test(email)) return false;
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
  return \`\${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64\`;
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
        if (!rules.fields.includes(key)) throw new GuardError(\`訪客不可填寫欄位：\${key}\`);
      }
      const hour = Math.floor(Date.now() / HOUR_MS);
      const prefix = \`\${Model.modelName}|\${hour}\`;
      const senderKey = createHash("sha256").update(\`\${prefix}|\${senderGroup(sender)}\`).digest("hex").slice(0, 32);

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
        const used = await counters.findOne({ _id: \`\${prefix}|all\` });
        if ((used?.n ?? 0) >= rules.perHour) return { ok: false, reason: "busy" };
        if ((await take(\`\${prefix}|from|\${senderKey}\`)) > rules.perSenderPerHour) return { ok: false, reason: "sender" };
        if ((await take(\`\${prefix}|all\`)) > rules.perHour) return { ok: false, reason: "busy" };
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
`,
  "lib/sender.js": `import "server-only";
import { headers } from "next/headers";

// 訪客的來源位址，給 publicWriter() 限制同一來源的送出次數。
// Vercel 會覆寫 x-vercel-forwarded-for，訪客無法偽造。自行架站時，請讓反向代理覆寫 x-forwarded-for。
// 讀不到時回傳固定字串，所有讀不到來源的訪客會共用同一份名額。
export async function senderAddress() {
  const requestHeaders = await headers();
  const value = requestHeaders.get(process.env.VERCEL ? "x-vercel-forwarded-for" : "x-forwarded-for");
  return (value ?? "").split(",")[0].trim().slice(0, 64) || "unknown";
}
`,
  "tests/guard.test.js": `import { after, before, describe, it } from "node:test";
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
  console.warn("\\n⚠ 沒有設定 TEST_MONGODB_URI，資料隔離測試不會執行。以下的「通過」不包含資料隔離。\\n");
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
    assert.equal(isOwner({ user: { ...owner.user, email: "\\u212Aate@example.com" } }), false);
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
    const Unique = defineModel(\`GuardTestUnique\${Date.now()}\`, { code: { type: String, unique: true } });
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map(() => guard(Unique, alice).create({ code: "same" })));
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(await guard(Unique, alice).count({ code: "same" }), 1);
    await mongoose.connection.dropCollection(Unique.collection.name);
  });

  it("unique 欄位已有重複資料時，讀寫都會拋出說明原因的錯誤", async () => {
    const name = \`GuardTestDup\${Date.now()}\`;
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
      await counters.deleteMany({ _id: /^GuardTestBooking\\|/ });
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
    assert.equal(await counters.countDocuments({ _id: /^GuardTestBooking\\|.*\\|from\\|/ }), 3);

    // 同時送出很多筆：剛好放行到上限，不多也不少。
    await reset();
    const race = await Promise.all(
      Array.from({ length: 12 }, (_, index) => from(\`9.9.9.\${index}\`).create({ name: "搶", slot: \`race-\${index}\` })),
    );
    assert.equal(race.filter((result) => result.ok).length, 4);
    assert.equal(await inbox.count(), 4);
    // 已經被擋的來源一直送，不會擠掉別人的名額，也不會寫入。
    await reset();
    await from("6.6.6.6").create({ name: "a", slot: "f-1" });
    await from("6.6.6.6").create({ name: "a", slot: "f-2" });
    const flood = Promise.all(Array.from({ length: 30 }, (_, index) => from("6.6.6.6").create({ name: "灌", slot: \`flood-\${index}\` })));
    assert.deepEqual(await from("7.7.7.7").create({ name: "正常人", slot: "f-3" }), { ok: true });
    assert.ok((await flood).every((result) => result.reason === "sender"));
    assert.equal(await inbox.count(), 3);

    // 總筆數 5 筆：滿了就不能再新增，站長刪除後才恢復。
    await counters.deleteMany({ _id: /^GuardTestBooking\\|/ });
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
`,
  "lib/auth.js": `import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { MongoClient } from "mongodb";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { authSecret } from "./auth-secret";
import { databaseOptions } from "./db/name";
import { isEmailEnabled, sendEmail } from "./email";

const NAME_MAX = 80;
const LINK_MINUTES = 60;
const SIGN_UP_FIELDS = ["name", "email", "password"];

const https = (host) => (host ? \`https://\${host}\` : undefined);
const isLocal = (url) => /^https?:\\/\\/(localhost|127\\.0\\.0\\.1)(:\\d+)?\\/?$/.test(url ?? "");

// 正式網站卻沒有設定網址時，只有本機可以寄信與使用 Google 登入，避免連結指向 localhost。
const isLocalRequest = (headers) => isLocal(\`http://\${headers?.get("host")}\`);

// 同時接受有 www 與沒有 www 的網址。
function withWww(url) {
  const { protocol, host } = new URL(url);
  return [url, \`\${protocol}//\${host.startsWith("www.") ? host.slice(4) : \`www.\${host}\`}\`];
}

function siteUrls() {
  const { BETTER_AUTH_URL, VERCEL_ENV, VERCEL_URL, VERCEL_BRANCH_URL, VERCEL_PROJECT_PRODUCTION_URL } =
    process.env;
  const vercelHosts = [https(VERCEL_URL), https(VERCEL_BRANCH_URL)].filter(Boolean);

  // 預覽版一律用自己的網址，避免信中的連結把使用者導到正式站。
  if (VERCEL_ENV === "preview" && vercelHosts.length > 0) {
    return { baseURL: vercelHosts.at(-1), trustedOrigins: vercelHosts };
  }

  const production =
    (isLocal(BETTER_AUTH_URL) ? undefined : BETTER_AUTH_URL) || https(VERCEL_PROJECT_PRODUCTION_URL);
  if (production) {
    return { baseURL: production, trustedOrigins: [...withWww(production), ...vercelHosts] };
  }

  // 本機：3000 被占用時 Next.js 會換連接埠，所以接受任何本機連接埠。
  return {
    baseURL: {
      allowedHosts: ["localhost:*", "127.0.0.1:*"],
      protocol: "http",
      fallback: "http://localhost:3000",
    },
  };
}

// 登入資料由 Better Auth 專用的連線管理，不經過 Mongoose。
function connectClient() {
  globalThis.__authClient ??= new MongoClient(process.env.MONGODB_URI, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 8000,
  })
    .connect()
    .catch((error) => {
      globalThis.__authClient = undefined;
      throw error;
    });
  return globalThis.__authClient;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const passwordLink = (origin, token) => \`\${origin}/reset-password?token=\${encodeURIComponent(token)}\`;

const limitProfile = async (user) => ({
  data: {
    ...user,
    ...(typeof user.name === "string" && { name: user.name.trim().slice(0, NAME_MAX) }),
    ...(typeof user.image === "string" && user.image.length > 2048 && { image: null }),
  },
});

// 只有信箱註冊可以建立未驗證的帳號。Google 等登入方式回報「信箱未驗證」時一律不建立，
// 否則別人可以先用你的信箱建立帳號，等你啟用後再用同一個 Google 帳號登入。
const createProfile = async (user, ctx) =>
  !user.emailVerified && ctx?.path !== "/sign-up/email" ? false : limitProfile(user);

/**
 * 註冊流程：只收姓名與信箱，密碼由信箱主人點開信中連結後自己設定。
 * 這樣別人就算先用你的信箱註冊，也永遠不會知道可以登入的密碼。
 */
const beforeAuth = createAuthMiddleware(async (ctx) => {
  const needsEmail = ctx.path === "/sign-up/email" || ctx.path === "/request-password-reset";
  if (needsEmail && !isEmailEnabled()) {
    throw new APIError("SERVICE_UNAVAILABLE", { code: "EMAIL_NOT_CONFIGURED", message: "Email is not configured" });
  }
  const needsSiteUrl = needsEmail || ctx.path === "/sign-in/social";
  if (needsSiteUrl && typeof siteUrls().baseURL !== "string" && !isLocalRequest(ctx.headers)) {
    console.error("缺少環境變數 BETTER_AUTH_URL，無法寄信或使用 Google 登入");
    throw new APIError("FORBIDDEN", { code: "INVALID_ORIGIN", message: "BETTER_AUTH_URL is not configured" });
  }
  if (ctx.path !== "/sign-up/email") return;

  // Better Auth 會合併原本的內容，所以多餘的欄位要直接拒絕，不能只是忽略。
  if (Object.keys(ctx.body ?? {}).some((key) => !SIGN_UP_FIELDS.includes(key))) {
    throw new APIError("BAD_REQUEST", { code: "INVALID_FIELDS", message: "Unexpected fields" });
  }
  const name = typeof ctx.body?.name === "string" ? ctx.body.name.trim() : "";
  if (!name || name.length > NAME_MAX) {
    throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Invalid name" });
  }
  // 不採用請求中的密碼，改用沒有人知道的隨機密碼。
  // 名稱先放信箱的前半段，等信箱主人點開信中連結後才換成那一次填寫的名稱，別人就無法替他取名。
  ctx.context.signUpName = name;
  const placeholder = String(ctx.body.email).split("@")[0];
  return {
    context: { body: { name: placeholder, email: ctx.body.email, password: randomBytes(32).toString("base64url") } },
  };
});

const afterAuth = createAuthMiddleware(async (ctx) => {
  if (ctx.path === "/reset-password") return applySignUpName(ctx);
  if (ctx.path !== "/sign-up/email") return;
  const { returned, internalAdapter, baseURL } = ctx.context;
  // 同一個新信箱同時送出多次時，後面幾次會建立失敗；帳號其實已存在，照一般流程處理才不會洩漏差異。
  const isDuplicate = returned?.body?.code === "FAILED_TO_CREATE_USER";
  if (returned instanceof Error && !isDuplicate) return;

  const findUser = () => internalAdapter.findUserByEmail(ctx.body.email.toLowerCase());
  let found = await findUser();
  // 同時送出時，另一個請求可能還沒寫完，稍等一下再找。
  for (let tries = 0; isDuplicate && !found?.user && tries < 20; tries += 1) {
    await wait(100);
    found = await findUser();
  }
  if (!found?.user) {
    console.error("註冊後找不到帳號");
    throw new APIError("INTERNAL_SERVER_ERROR", { code: "SIGN_UP_FAILED", message: "Failed to sign up" });
  }
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + LINK_MINUTES * 60_000);
  await internalAdapter.createVerificationValue({
    identifier: \`reset-password:\${token}\`,
    value: found.user.id,
    expiresAt,
  });
  if (!found.user.emailVerified) {
    await internalAdapter.createVerificationValue({
      identifier: \`sign-up-name:\${token}\`,
      value: \`\${found.user.id}:\${ctx.context.signUpName}\`,
      expiresAt,
    });
  }
  try {
    // 新信箱與已註冊的信箱都會寄信並等待結果，所以寄送失敗可以如實回報。
    await sendEmail({
      to: found.user.email,
      subject: "設定密碼並啟用帳號",
      text: [
        "有人用這個信箱申請帳號。如果是你，請點以下連結設定密碼，完成後就能登入：",
        passwordLink(new URL(baseURL).origin, token),
        \`連結 \${LINK_MINUTES} 分鐘內有效。如果你已經有帳號，這個連結會重設密碼。\`,
        "不是你本人申請的話，請忽略這封信，不要點連結。",
      ].join("\\n\\n"),
    });
  } catch (error) {
    console.error("註冊信寄送失敗", error);
    // 寄信服務還在測試模式：只有站長自己的信箱收得到，如實告訴訪客，不要讓他一直重試。
    if (error?.code === "EMAIL_TEST_MODE") {
      throw new APIError("FORBIDDEN", { code: "EMAIL_TEST_MODE", message: "Email is in test mode" });
    }
    throw new APIError("BAD_GATEWAY", { code: "EMAIL_SEND_FAILED", message: "Failed to send email" });
  }
  // 不論信箱是否已註冊，都回傳相同內容。直接回傳 Response，才不會沿用建立失敗時的狀態碼。
  return Response.json({ status: true });
});

// 信箱主人用註冊信設定密碼後，才採用那封信對應的名稱。
async function applySignUpName(ctx) {
  const { returned, internalAdapter } = ctx.context;
  if (returned instanceof Error) return;
  const saved = await internalAdapter.consumeVerificationValue(\`sign-up-name:\${ctx.body.token || ctx.query?.token}\`);
  if (!saved) return;
  const [id] = saved.value.split(":", 1);
  await internalAdapter.updateUser(id, { name: saved.value.slice(id.length + 1) });
}

async function createAuth() {
  const { MONGODB_URI, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, VERCEL } = process.env;
  if (!MONGODB_URI) throw new Error("缺少環境變數 MONGODB_URI");
  // 沒有設定 BETTER_AUTH_SECRET 時，由資料庫密碼推導，見 lib/auth-secret.js。
  const secret = authSecret();

  const client = await connectClient();

  const auth = betterAuth({
    ...siteUrls(),
    secret,
    database: mongodbAdapter(client.db(databaseOptions(MONGODB_URI).dbName), { client }),
    rateLimit: {
      enabled: process.env.NODE_ENV === "production",
      storage: "database",
      customRules: {
        "/sign-up/email": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
      },
    },
    advanced: {
      // Vercel 會覆寫這個標頭，訪客無法偽造。自行架站時，請讓反向代理覆寫 x-forwarded-for，
      // 不要轉送訪客傳來的值，否則登入次數限制可以被繞過。
      ipAddress: { ipAddressHeaders: VERCEL ? ["x-vercel-forwarded-for"] : ["x-forwarded-for"] },
    },
    onAPIError: { errorURL: "/sign-in" },
    // 範本沒有修改密碼的畫面，所以關閉這個 API。要提供時再移除這一行，並要求登出其他裝置（revokeOtherSessions），
    // 同時刪除該使用者還沒用過的重設連結。
    // 信箱驗證改由註冊信裡的設定密碼連結完成，也沒有更換信箱的功能，所以一併關閉用不到的驗證與換信箱 API。
    disabledPaths: ["/change-password", "/verify-email", "/send-verification-email", "/change-email"],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: LINK_MINUTES * 60,
      // 只有已註冊的信箱才會寄信，所以放到回應之後，減少回應時間的差異。
      sendResetPassword: async ({ user, url, token }) => {
        after(() =>
          sendEmail({
            to: user.email,
            subject: "重設密碼",
            text: [
              "點以下連結重設密碼：",
              passwordLink(new URL(url).origin, token),
              \`連結 \${LINK_MINUTES} 分鐘內有效。不是你本人申請的話，請忽略這封信。\`,
            ].join("\\n\\n"),
          }).catch((error) => console.error("重設密碼信寄送失敗", error)),
        );
      },
      // 能打開信中連結，就證明信箱是本人的；同時讓其他還沒用過的連結失效。
      onPasswordReset: async ({ user }) => {
        const { internalAdapter, adapter } = await auth.$context;
        await adapter.deleteMany({
          model: "verification",
          where: [
            { field: "value", value: user.id },
            { field: "identifier", operator: "starts_with", value: "reset-password:" },
          ],
        });
        if (!user.emailVerified) {
          // 啟用前就連結的 Google 等登入方式，沒有證明屬於信箱主人，一併移除。
          await adapter.deleteMany({
            model: "account",
            where: [
              { field: "userId", value: user.id },
              { field: "providerId", operator: "ne", value: "credential" },
            ],
          });
          await internalAdapter.updateUser(user.id, { emailVerified: true });
          return;
        }
        // 帳號早已啟用（例如用過 Google 登入），就不再採用註冊信裡的名稱。
        await adapter.deleteMany({
          model: "verification",
          where: [
            { field: "value", operator: "starts_with", value: \`\${user.id}:\` },
            { field: "identifier", operator: "starts_with", value: "sign-up-name:" },
          ],
        });
      },
    },
    account: {
      // 依上面的註冊流程，未驗證的帳號沒有人知道密碼，因此信箱主人用 Google 登入時可以安全接手。
      // 如果資料庫裡有用其他方式建立的未驗證帳號，請先刪除那些帳號。
      accountLinking: { requireLocalEmailVerified: false },
    },
    socialProviders:
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        ? // 範本只用轉址方式登入，所以關閉直接送出 Google 憑證（id token）的登入入口。
          { google: { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, disableIdTokenSignIn: true } }
        : {},
    databaseHooks: { user: { create: { before: createProfile }, update: { before: limitProfile } } },
    hooks: { before: beforeAuth, after: afterAuth },
    plugins: [nextCookies()],
  });

  await auth.$context;
  return auth;
}

let authPromise;

// 第一次使用才建立：還沒設定環境變數時仍可建置；連線失敗時不留下壞掉的結果，下次會重試。
export function getAuth() {
  authPromise ??= createAuth().catch((error) => {
    authPromise = undefined;
    throw error;
  });
  return authPromise;
}

export const isGoogleEnabled = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
`,
  "lib/auth-secret.js": `import { scryptSync } from "node:crypto";
import { databaseOptions } from "./db/name.js";

// 密碼裡若有沒編碼的 @，以最後一個 @ 為界。
const PARTS = /^mongodb(?:\\+srv)?:\\/\\/([^:@/]+):([^/]+)@([^/?@]+)(?:\\/([^?]*))?/;
// Vercel 建立資料庫時使用的帳號名稱，密碼由機器產生。
const VERCEL_USER = /^Vercel-Admin-/;
const MIN_LENGTH = 16;
const MIN_DISTINCT = 10;

let cached;

// 登入密鑰是否可用。用來決定要不要帶站長去補設定，不會回傳密鑰。
export function hasAuthSecret() {
  try {
    return Boolean(authSecret());
  } catch {
    return false;
  }
}

/**
 * 登入密鑰。有設定 BETTER_AUTH_SECRET 時以它為準。
 *
 * 沒有設定、而且資料庫是由 Vercel 建立時，從 MONGODB_URI 裡的資料庫密碼推導，部署時就不用另外準備一組密鑰。
 * 這個密碼由機器產生，也不存在資料庫裡，所以資料庫內容或備份外流時，別人仍然無法偽造登入狀態。
 * 注意：拿到連線字串的人可以算出這把密鑰，所以連線字串要和密鑰一樣小心保管。
 * 自己建立的資料庫（密碼可能是人想出來的）不推導，必須自行設定，
 * 否則有人可以拿自己的登入狀態離線猜出資料庫密碼。更換資料庫密碼後，所有人都要重新登入。
 */
export function authSecret() {
  const { BETTER_AUTH_SECRET, MONGODB_URI } = process.env;
  if (BETTER_AUTH_SECRET) {
    if (BETTER_AUTH_SECRET.length < 32) throw new Error("BETTER_AUTH_SECRET 至少需要 32 個字元");
    return BETTER_AUTH_SECRET;
  }

  const [, user, encoded, host, name = ""] = PARTS.exec(MONGODB_URI ?? "") ?? [];
  let password = encoded ?? "";
  try {
    password = decodeURIComponent(password);
  } catch {
    // 不是合法的編碼時，直接使用原本的字串。
  }
  const generated = VERCEL_USER.test(user ?? "") && password.length >= MIN_LENGTH && new Set(password).size >= MIN_DISTINCT;
  if (!generated) {
    throw new Error("缺少環境變數 BETTER_AUTH_SECRET。只有由 Vercel 建立的資料庫可以不填，其他情況請自行設定");
  }
  // 不同環境使用不同的資料庫名稱，所以正式環境與預覽版的密鑰也不同。
  const database = databaseOptions(MONGODB_URI).dbName ?? name;
  const salt = \`zerotolive:auth:v1|\${user}@\${host}|\${database}\`;
  const key = \`\${MONGODB_URI}|\${database}\`;
  if (cached?.key === key) return cached.secret;
  const secret = scryptSync(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex");
  cached = { key, secret };
  return secret;
}
`,
  "lib/auth-client.js": `"use client";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
`,
  "lib/auth-messages.js": `const MESSAGES = {
  INVALID_EMAIL_OR_PASSWORD: "信箱或密碼不正確。如果還沒設定密碼，請用「忘記密碼」重新取得連結",
  EMAIL_NOT_VERIFIED: "信箱尚未驗證，請用「忘記密碼」重新取得連結",
  INVALID_EMAIL: "信箱格式不正確",
  VALIDATION_ERROR: "內容格式不正確，請檢查信箱",
  INVALID_NAME: "請填寫名稱，最多 80 個字",
  PASSWORD_TOO_SHORT: "密碼至少需要 8 個字元",
  PASSWORD_TOO_LONG: "密碼最多 128 個字元",
  INVALID_TOKEN: "連結已失效，請重新申請",
  EMAIL_NOT_CONFIGURED: "網站準備中，還不能註冊或重設密碼",
  EMAIL_SEND_FAILED: "信件寄送失敗，請稍後再試",
  EMAIL_TEST_MODE: "目前還沒開放註冊。如果你是站長，請用你登入 Vercel（或註冊 Resend）的信箱",
  INVALID_ORIGIN: "目前的網址與網站設定不符，請改用正式網址，或檢查 BETTER_AUTH_URL",
  AUTH_UNAVAILABLE: "登入服務暫時無法連線，請稍後再試",
};

export const authMessage = (error) =>
  error.status === 429
    ? "嘗試次數太多，請等一分鐘再試"
    : (MESSAGES[error.code] ?? (error.status >= 500 ? MESSAGES.AUTH_UNAVAILABLE : "操作失敗，請稍後再試"));

// 送出登入相關請求；斷線時也回傳 error，畫面才不會一直停在「處理中」。
export async function authRequest(send) {
  try {
    return await send();
  } catch {
    return { error: { code: "AUTH_UNAVAILABLE" } };
  }
}

// Google 登入失敗時，Better Auth 會帶著 ?error= 回到登入頁。
export const signInNotice = (code) => {
  if (typeof code !== "string" || !code) return "";
  if (code === "access_denied") return "你取消了 Google 登入";
  return "Google 登入沒有完成，請再試一次或改用信箱登入";
};
`,
  "lib/session.js": `import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";

export async function getSession() {
  // 先讀 headers：建置時會在這裡停住，不需要環境變數也能完成 build。
  const requestHeaders = await headers();
  return (await getAuth()).api.getSession({ headers: requestHeaders });
}

export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
`,
  "app/api/auth/[...all]/route.js": `import { getAuth } from "@/lib/auth";

async function handler(request) {
  try {
    return await (await getAuth()).handler(request);
  } catch (error) {
    console.error("登入服務無法使用", error);
    return Response.json({ code: "AUTH_UNAVAILABLE", message: "Service unavailable" }, { status: 503 });
  }
}

export { handler as GET, handler as POST };
`,
  "components/auth-form.js": `"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { authClient } from "@/lib/auth-client";
import { authMessage, authRequest } from "@/lib/auth-messages";

export function AuthForm({ mode, googleEnabled, emailEnabled = true, notice = "" }) {
  const isSignUp = mode === "sign-up";
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(notice);
  const [sent, setSent] = useState(null);

  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (isSignUp) return sendSignUp(fields);

    setPending(true);
    setError("");
    const { error } = await authRequest(() => authClient.signIn.email(fields));
    setPending(false);
    if (error) return setError(authMessage(error));
    router.push("/dashboard");
    router.refresh();
  }

  // 註冊時不收密碼：密碼由信箱主人點開信中連結後設定。
  async function sendSignUp({ name, email }) {
    setPending(true);
    setError("");
    const { error } = await authRequest(() =>
      authClient.$fetch("/sign-up/email", { method: "POST", body: { name, email, password: "" } }),
    );
    setPending(false);
    if (error) setError(authMessage(error));
    else setSent({ name, email, times: (sent?.times ?? 0) + 1 });
  }

  function editEmail() {
    setError("");
    setSent(null);
  }

  async function signInWithGoogle() {
    setError("");
    const { error } = await authRequest(() =>
      authClient.signIn.social({
        provider: "google",
        callbackURL: "/dashboard",
        errorCallbackURL: "/sign-in",
      }),
    );
    if (error) setError(authMessage(error));
  }

  if (sent) {
    return (
      <div className="grid gap-4 text-sm">
        <p role="status" className="break-words">
          {sent.times > 1 ? "已重新寄信到" : "已寄信到"} {sent.email}。請點信中的連結設定密碼，完成後就能登入。
        </p>
        <p className="text-muted-foreground">沒收到？請先檢查垃圾信匣，再重新寄送。</p>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Button type="button" variant="outline" disabled={pending} onClick={() => sendSignUp(sent)}>
          {pending ? "處理中…" : "重新寄送"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={editEmail}>
          改用其他信箱
        </Button>
      </div>
    );
  }

  const showForm = !isSignUp || emailEnabled;

  return (
    <div className="grid gap-5">
      {!showForm && !googleEnabled && (
        <p role="alert" className="text-sm text-destructive">
          {authMessage({ code: "EMAIL_NOT_CONFIGURED" })}
        </p>
      )}
      {showForm && (
        // method="post"：關閉 JavaScript 時也不會把密碼放進網址。
        <form method="post" onSubmit={submit} className="grid gap-4">
          {isSignUp && <Field label="名稱" name="name" autoComplete="name" maxLength={80} />}
          <Field label="信箱" name="email" type="email" autoComplete="email" />
          {!isSignUp && (
            <Field label="密碼" name="password" type="password" autoComplete="current-password" />
          )}
          <Button type="submit" disabled={pending}>
            {pending ? "處理中…" : isSignUp ? "寄送註冊信" : "登入"}
          </Button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {googleEnabled && (
        <Button type="button" variant="outline" onClick={signInWithGoogle}>
          使用 Google 繼續
        </Button>
      )}

      <div className="flex justify-between text-sm text-muted-foreground">
        <Link className="underline-offset-4 hover:underline" href={isSignUp ? "/sign-in" : "/sign-up"}>
          {isSignUp ? "已有帳號？登入" : "還沒有帳號？註冊"}
        </Link>
        {!isSignUp && (
          <Link className="underline-offset-4 hover:underline" href="/forgot-password">
            忘記密碼
          </Link>
        )}
      </div>
    </div>
  );
}
`,
  "components/auth-shell.js": `import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AuthShell({ title, description, children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-16">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">{title}</h1>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}
`,
  "components/field.js": `import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Field({ label, name, ...props }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} required {...props} />
    </div>
  );
}
`,
  "components/password-forms.js": `"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { authClient } from "@/lib/auth-client";
import { authMessage, authRequest } from "@/lib/auth-messages";

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");

  async function submit(event) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setPending(true);
    const { error } = await authRequest(() =>
      authClient.requestPasswordReset({ email, redirectTo: "/reset-password" }),
    );
    setPending(false);
    setStatus(
      error
        ? authMessage(error)
        : "如果這個信箱已註冊，你會收到重設密碼的連結。沒收到時，請檢查垃圾信匣，或稍後再寄一次。",
    );
  }

  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <Field label="信箱" name="email" type="email" autoComplete="email" />
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "處理中…" : "寄送重設連結"}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const newPassword = new FormData(event.currentTarget).get("password");
    setPending(true);
    setError("");
    const { error } = await authRequest(() => authClient.resetPassword({ newPassword, token }));
    setPending(false);
    if (error) setError(authMessage(error));
    else router.push("/sign-in?ready=1");
  }

  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <Field label="新密碼" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "處理中…" : "設定密碼"}
      </Button>
    </form>
  );
}
`,
  "components/sign-out-button.js": `"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { authRequest } from "@/lib/auth-messages";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setPending(true);
    setFailed(false);
    const { error } = await authRequest(() => authClient.signOut());
    setPending(false);
    // 沒有成功登出就留在原頁，避免使用者以為已經登出。
    if (error) return setFailed(true);
    router.push("/");
    router.refresh();
  }

  return (
    <div className="grid shrink-0 justify-items-end gap-1">
      <Button variant="outline" size="sm" disabled={pending} onClick={signOut}>
        登出
      </Button>
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          登出失敗，請再試一次
        </p>
      )}
    </div>
  );
}
`,
  "app/sign-in/page.js": `import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";
import { signInNotice } from "@/lib/auth-messages";

export const metadata = { title: "登入" };
export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }) {
  const { error, ready } = await searchParams;

  return (
    <AuthShell title="登入" description={ready ? "密碼已設定，請登入" : "歡迎回來"}>
      <AuthForm mode="sign-in" googleEnabled={isGoogleEnabled()} notice={signInNotice(error)} />
    </AuthShell>
  );
}
`,
  "app/sign-up/page.js": `import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";
import { isEmailEnabled } from "@/lib/email";

export const metadata = { title: "建立帳號" };
export const dynamic = "force-dynamic";

export default function SignUpPage() {
  const emailEnabled = isEmailEnabled();
  const description = emailEnabled ? "我們會寄信給你，由你設定密碼" : "目前只開放使用 Google 建立帳號";

  return (
    <AuthShell title="建立帳號" description={isGoogleEnabled() || emailEnabled ? description : "網站準備中"}>
      <AuthForm mode="sign-up" googleEnabled={isGoogleEnabled()} emailEnabled={emailEnabled} />
    </AuthShell>
  );
}
`,
  "app/forgot-password/page.js": `import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/components/password-forms";

export const metadata = { title: "忘記密碼" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="忘記密碼" description="輸入信箱，我們會寄重設連結給你">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
`,
  "app/reset-password/page.js": `import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/components/password-forms";

// 網址含有一次性連結，不讓瀏覽器把它傳給其他網頁。
export const metadata = { title: "設定密碼", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }) {
  const { token } = await searchParams;

  return (
    <AuthShell title="設定密碼" description="請輸入新的密碼">
      {typeof token === "string" ? (
        <ResetPasswordForm token={token} />
      ) : (
        <Link href="/forgot-password" className="text-sm underline underline-offset-4">
          連結已失效，重新申請
        </Link>
      )}
    </AuthShell>
  );
}
`,
  "tests/auth.e2e.js": `// 啟動真正的網站，走完註冊、設定密碼與登入。需要 TEST_MONGODB_URI（專用測試資料庫）：npm run test:auth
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
const address = (name) => \`\${name}-\${run}@example.com\`;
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
  throw new Error(\`\${message}\\n\${log.slice(-2000)}\`);
}

const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const post = (path, body, headers = {}) =>
  fetch(\`\${base}/api/auth\${path}\`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, ...headers },
    body: JSON.stringify(body),
  });

const tokens = (email) =>
  log
    .split("[開發模式信件]")
    .filter((mail) => mail.includes(\`收件人：\${email}\\n\`))
    .map((mail) => mail.match(/reset-password\\?token=([\\w%-]+)/)[1]);
const signIn = (email, password) => post("/sign-in/email", { email, password });
const cookies = (response) => response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

// 假的 Google：在網站啟動前換掉換取憑證的請求，不會連到真的 Google。
// 授權碼的格式是「信箱前半段:verified」或「信箱前半段:unverified」，決定 Google 回報的信箱與是否已驗證。
const FAKE_GOOGLE = \`
const realFetch = globalThis.fetch;
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
globalThis.fetch = async (input, init) => {
  if (!String(input?.url ?? input).startsWith("https://oauth2.googleapis.com/token")) return realFetch(input, init);
  const [name, state] = new URLSearchParams(String(init.body)).get("code").split(":");
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "https://accounts.google.com", aud: "test-client", sub: "google-" + name, name,
    email: name + "@example.com", email_verified: state === "verified", iat: now, exp: now + 3600 };
  return Response.json({ access_token: "x", token_type: "Bearer", expires_in: 3600, scope: "openid email profile",
    id_token: part({ alg: "RS256", typ: "JWT" }) + "." + part(claims) + ".x" });
};\`;

// 走完 Google 登入，回傳最後被導向的網址。
async function googleSignIn(name, state) {
  const start = await post("/sign-in/social", { provider: "google", callbackURL: "/dashboard" });
  const { url } = await start.json();
  const query = new URLSearchParams({ code: \`\${name}:\${state}\`, state: new URL(url).searchParams.get("state") });
  const callback = await fetch(\`\${base}/api/auth/callback/google?\${query}\`, {
    redirect: "manual",
    headers: { cookie: cookies(start) },
  });
  return callback.headers.get("location");
}

describe("登入流程", () => {
  before(async () => {
    const port = await freePort();
    base = \`http://localhost:\${port}\`;
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(port)], {
      env: {
        ...process.env,
        MONGODB_URI: databaseUri,
        // TEST_DERIVED_SECRET=1 時不設定密鑰，改測由資料庫密碼推導的做法（連線字串要有夠長的密碼）。
        BETTER_AUTH_SECRET: process.env.TEST_DERIVED_SECRET ? "" : randomBytes(32).toString("hex"),
        BETTER_AUTH_URL: "",
        // 清空寄信設定，信件只會印在終端機，不會真的寄出。
        RESEND_API_KEY: "",
        MAILGUN_API_KEY: "",
        GOOGLE_CLIENT_ID: "test-client",
        GOOGLE_CLIENT_SECRET: "test-secret",
        NODE_OPTIONS: \`--import data:text/javascript,\${encodeURIComponent(FAKE_GOOGLE)}\`,
      },
    });
    for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => (log += chunk));
    await until(() => fetch(\`\${base}/api/auth/ok\`).then((r) => r.ok, () => false), "網站沒有啟動。如果 npm run dev 還開著，請先關閉");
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
    const cookie = cookies(await signIn(email, "owner-pass-2"));
    await post("/update-user", { name: "x".repeat(5000) }, { cookie });
    const session = await (await fetch(\`\${base}/api/auth/get-session\`, { headers: { cookie } })).json();
    assert.equal(session.user.name.length, 80);
  });

  it("Google 回報信箱未驗證時，不能先佔用別人的帳號", async () => {
    const name = \`preempt-\${run}\`;
    const email = \`\${name}@example.com\`;
    assert.match(await googleSignIn(name, "unverified"), /\\/sign-in\\?error=/);

    await post("/sign-up/email", { name: "本人", email, password: "" });
    const token = await until(() => tokens(email)[0], "沒有收到信");
    assert.equal((await post("/reset-password", { newPassword: "owner-pass-1", token })).status, 200);
    assert.match(await googleSignIn(name, "unverified"), /\\/sign-in\\?error=/);
    assert.equal((await signIn(email, "owner-pass-1")).status, 200);
    // 直接送出 Google 憑證的登入入口已關閉，不能繞過上面的檢查。
    const direct = await post("/sign-in/social", { provider: "google", idToken: { token: "x.y.z" } });
    assert.ok(direct.status >= 400 && cookies(direct) === "", \`id token 登入應該被拒絕：\${direct.status}\`);
    // 信箱已驗證的 Google 帳號可以正常登入同一個帳號。
    assert.match(await googleSignIn(name, "verified"), /\\/dashboard$/);
  });

  it("修改密碼的 API 已關閉", async () => {
    const cookie = cookies(await signIn(address("victim"), "owner-pass-2"));
    const body = { currentPassword: "owner-pass-2", newPassword: "another-pass-3" };
    assert.equal((await post("/change-password", body, { cookie })).status, 404);
    assert.equal((await signIn(address("victim"), "owner-pass-2")).status, 200);
  });

  it("其他網站不能送出登入請求", async () => {
    const response = await post("/sign-up/email", { name: "x", email: address("x") }, { origin: "https://evil.example" });
    assert.equal(response.status, 403);
  });
});
`,
  "lib/email.js": `import "server-only";
import { Resend } from "resend";

// Resend 提供的測試寄件人：不用驗證網域，但只能寄到 Resend 帳號本人的信箱。
const TEST_FROM = "onboarding@resend.dev";

const isProduction = () => process.env.NODE_ENV === "production";

// 正式模式一定要設定寄信，否則 sendEmail() 會拋錯，註冊頁也會停用。
export const isEmailEnabled = () => !isProduction() || Boolean(process.env.RESEND_API_KEY);

// 還沒設定自己的寄件人：信只會寄到站長自己的信箱，其他人還不能註冊。
export const isEmailTestMode = () =>
  Boolean(process.env.RESEND_API_KEY) && (process.env.EMAIL_FROM || TEST_FROM).includes("@resend.dev");

export async function sendEmail({ to, subject, text }) {
  if (!isEmailEnabled()) throw new Error("缺少環境變數 RESEND_API_KEY");

  if (!process.env.RESEND_API_KEY) {
    // 本機開發沒有金鑰時，直接把信件內容印在終端機。
    console.log(\`\\n[開發模式信件] 收件人：\${to}\\n主旨：\${subject}\\n\${text}\\n\`);
    return;
  }

  // 沒有設定 EMAIL_FROM 時使用測試寄件人，站長可以先用自己的信箱試用。
  const from = process.env.EMAIL_FROM || TEST_FROM;
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from, to, subject, text });
  if (!error) return;

  if (error.statusCode === 403 && from.includes("@resend.dev")) {
    const failure = new Error(
      "寄信失敗：還沒驗證網域，目前只能寄到你註冊 Resend 的那個信箱。" +
        "要讓其他人收到信，請到 https://resend.com/domains 驗證網域，再把 EMAIL_FROM 設成該網域的寄件人",
    );
    failure.code = "EMAIL_TEST_MODE";
    throw failure;
  }
  throw new Error(\`寄信失敗：\${error.message}\`);
}
`,
};
