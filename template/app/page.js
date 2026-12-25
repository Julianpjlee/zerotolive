import Link from "next/link";
import { StartForm } from "@/components/start-form";
import { isGoogleEnabled } from "@/lib/auth";
import { hasAuthSecret } from "@/lib/auth-secret";
import { isEmailEnabled } from "@/lib/email";
import { repoName } from "@/lib/start-prompt";

// 依目前的設定決定要不要顯示登入連結，所以每次開啟都重新判斷。
export const dynamic = "force-dynamic";

// 剛部署好的起始畫面：帶站長把想做的事交給 AI。AI 會把這一頁換成真正的首頁。
// 任何人都看得到這一頁，所以只放公開的內容；開啟會員註冊的步驟在 /setup，需要時才用。
export default function HomePage() {
  const open = hasAuthSecret() && (isEmailEnabled() || isGoogleEnabled());

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight text-balance">網站上線了</h1>
      <p className="text-lg text-muted-foreground">接下來，用一句話說說你想做什麼。</p>
      <StartForm repo={repoName()} membersOpen={open} />
      <p className="text-sm text-muted-foreground">
        這一頁是暫時的，AI 改好後會換成你的網站。
        {open && (
          <>
            {" "}
            <Link href="/sign-in" className="underline">
              登入
            </Link>
            {"、"}
            <Link href="/sign-up" className="underline">
              註冊
            </Link>
          </>
        )}
      </p>
    </main>
  );
}
