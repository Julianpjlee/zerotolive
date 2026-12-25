import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";
import { hasAuthSecret } from "@/lib/auth-secret";
import { isEmailEnabled } from "@/lib/email";

export const metadata = { title: "完成設定", robots: { index: false } };
export const dynamic = "force-dynamic";

// 給站長看的下一步。只有固定的說明文字，不顯示任何設定值；設定完成後這一頁就會消失。
export default function SetupPage() {
  // 資料庫不是由 Vercel 建立時，要先自己設定登入密鑰，否則登入功能無法使用。
  if (!hasAuthSecret()) {
    return (
      <AuthShell title="還需要登入密鑰" description="資料庫不是由 Vercel 建立時，要自己設定一次">
        <ol className="grid list-decimal gap-2 pl-5 text-sm">
          <li>在 Vercel 打開這個專案，到 Settings、Environment Variables。</li>
          <li>
            新增 <code>BETTER_AUTH_SECRET</code>，值填一段 32 個字以上的隨機文字。
          </li>
          <li>到 Deployments，按最新一筆右邊的「⋯」，選 Redeploy。</li>
        </ol>
      </AuthShell>
    );
  }
  if (isEmailEnabled() || isGoogleEnabled()) notFound();

  return (
    <AuthShell title="網站上線了" description="還差一步：開啟寄信，會員才能註冊">
      <ol className="grid list-decimal gap-2 pl-5 text-sm">
        <li>按下面的按鈕，到 Vercel。</li>
        <li>按 Install，選免費方案，連到這個網站的專案。</li>
        <li>在 Vercel 打開這個專案，到 Deployments，按最新一筆右邊的「⋯」，選 Redeploy。</li>
        <li>回到這個網站，用你登入 Vercel 的信箱註冊。</li>
      </ol>
      <Button asChild className="mt-5 w-full">
        <a href="https://vercel.com/marketplace/resend" target="_blank" rel="noopener noreferrer">
          到 Vercel 開啟寄信
        </a>
      </Button>
      <p className="mt-4 text-sm text-muted-foreground">
        已經有 Resend 帳號？改到 Vercel 專案的 Settings、Environment Variables 新增 <code>RESEND_API_KEY</code>
        ，再重新部署，並用你註冊 Resend 的信箱註冊。
      </p>
    </AuthShell>
  );
}
