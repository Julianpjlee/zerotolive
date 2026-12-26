import "server-only";
import { headers } from "next/headers";

// 訪客的來源位址，給 publicWriter() 限制同一來源的送出次數。
// Vercel 會覆寫 x-vercel-forwarded-for，訪客無法偽造。自行架站時，請讓反向代理覆寫 x-forwarded-for。
// 讀不到時回傳固定字串，所有讀不到來源的訪客會共用同一份名額。
export async function senderAddress() {
  const requestHeaders = await headers();
  const value = requestHeaders.get(process.env.VERCEL ? "x-vercel-forwarded-for" : "x-forwarded-for");
  return (value ?? "").split(",")[0].trim().slice(0, 64) || "unknown";
}
