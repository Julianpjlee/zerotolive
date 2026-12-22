import "server-only";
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
