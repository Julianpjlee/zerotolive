import mongoose from "mongoose";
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
