import { NextResponse } from "next/server";

// 網站用不到會員（沒有人需要登入）時改成 false：
// 登入、註冊、忘記密碼、/dashboard、/setup 與登入 API 都會變成「找不到頁面」。之後需要會員時改回 true 即可。
// 這只是把用不到的頁面收起來；資料的保護仍然靠登入檢查與權限層。
const MEMBERS = true;

export function proxy(request) {
  if (MEMBERS) return NextResponse.next();
  // 轉到一個不存在的網址，訪客看到的就是一般的「找不到頁面」。
  return NextResponse.rewrite(new URL("/_members-off", request.url));
}

export const config = {
  matcher: [
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/setup",
    "/dashboard/:path*",
    "/api/auth/:path*",
  ],
};
