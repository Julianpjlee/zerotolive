import Link from "next/link";
import { Button } from "@/components/ui/button";
import { isGoogleEnabled } from "@/lib/auth";
import { hasAuthSecret } from "@/lib/auth-secret";
import { isEmailEnabled } from "@/lib/email";

// 依目前的設定決定要不要顯示註冊按鈕，所以每次開啟都重新判斷。
export const dynamic = "force-dynamic";

export default function HomePage() {
  // 剛部署、還不能寄信（或還沒有登入密鑰）時先不開放註冊，並帶站長去完成最後一步（/setup）。
  const open = hasAuthSecret() && (isEmailEnabled() || isGoogleEnabled());

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight text-balance">在這裡寫下你的產品標題</h1>
      <p className="text-lg text-muted-foreground">
        登入、信箱驗證與資料權限都已經接好。把這頁換成你的產品介紹，就能開始開發。
      </p>
      {open ? (
        <div className="flex gap-3">
          <Button asChild size="lg">
            <Link href="/sign-up">免費註冊</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/sign-in">登入</Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <p>網站準備中，還沒開放註冊。</p>
          <Button asChild size="lg" className="justify-self-start">
            <Link href="/setup">我是站長，完成最後一步</Link>
          </Button>
        </div>
      )}
    </main>
  );
}
