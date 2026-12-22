import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight text-balance">在這裡寫下你的產品標題</h1>
      <p className="text-lg text-muted-foreground">
        登入、信箱驗證與資料權限都已經接好。把這頁換成你的產品介紹，就能開始開發。
      </p>
      <div className="flex gap-3">
        <Button asChild size="lg">
          <Link href="/sign-up">免費註冊</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/sign-in">登入</Link>
        </Button>
      </div>
    </main>
  );
}
