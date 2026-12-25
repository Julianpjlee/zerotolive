// 連線字串裡有寫資料庫名稱時，以它為準。
const NAMED = /^mongodb(\+srv)?:\/\/[^/?]+\/[^?]/;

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
  return { dbName: stage === "production" ? "app" : `app-${stage}` };
}
