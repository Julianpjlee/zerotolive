import { Builder } from "@/components/builder";
import { ThemeToggle } from "@/components/theme-toggle";
import { SITE } from "@/lib/stack-config";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-5 sm:px-8">
      <header className="flex h-16 items-center justify-between">
        <span className="font-semibold tracking-tight">{SITE.name}</span>
        <ThemeToggle />
      </header>

      <main>
        <section className="max-w-2xl pt-10 pb-12 sm:pt-16">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{SITE.tagline}</h1>
          <p className="mt-4 text-muted-foreground text-pretty">
            選好功能後按「複製給 AI」，貼到 Claude Code、Cursor 等工具，它就會照著建立專案並準備部署。不需要註冊，網站也不會收到你的任何資料。
          </p>
        </section>
        <Builder />
      </main>

      <footer className="mt-20 space-y-1 border-t py-8 text-sm text-muted-foreground">
        <p>免費額度查證日期：{SITE.verifiedAt}，申請前請以官方頁面為準。</p>
        <p>靈感來自 Marc Lou 公開分享的技術棧，與本人無關。</p>
        <p>
          給 AI 讀的說明：
          <a href="/llms.txt" className="underline underline-offset-4 hover:text-foreground">
            llms.txt
          </a>
        </p>
      </footer>
    </div>
  );
}
