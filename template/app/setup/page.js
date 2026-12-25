import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";
import { isEmailEnabled } from "@/lib/email";

export const metadata = { title: "開啟註冊" };
export const dynamic = "force-dynamic";

// 給站長看的下一步。只有固定的說明文字，不顯示任何設定值；開放註冊後這一頁就會消失。
export default function SetupPage() {
  if (isEmailEnabled() || isGoogleEnabled()) notFound();

  return (
    <AuthShell title="網站上線了" description="還差一步：開啟寄信，會員才能註冊">
      <ol className="grid list-decimal gap-2 pl-5 text-sm">
        <li>按下面的按鈕，到 Vercel。</li>
        <li>按 Install，選免費方案，連到這個網站的專案。</li>
        <li>回到 Vercel 的專案，按 Redeploy。</li>
        <li>回來用你的信箱註冊。</li>
      </ol>
      <Button asChild className="mt-5 w-full">
        <a href="https://vercel.com/marketplace/resend" target="_blank" rel="noopener noreferrer">
          到 Vercel 開啟寄信
        </a>
      </Button>
      <p className="mt-4 text-sm text-muted-foreground">
        已經有 Resend 帳號？改到 Vercel 專案的 Settings、Environment Variables 新增 <code>RESEND_API_KEY</code>，再重新部署。
      </p>
    </AuthShell>
  );
}
