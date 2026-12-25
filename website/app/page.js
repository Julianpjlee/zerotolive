import { Builder } from "@/components/builder";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { officialLinks } from "@/lib/generate";
import { DEPLOY_BUTTON, SITE } from "@/lib/stack-config";

const LINKS = officialLinks();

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
          {LINKS.deploy && (
            <div className="mt-6 space-y-3">
              <Button asChild size="lg">
                <a href={LINKS.deploy} target="_blank" rel="noopener noreferrer">
                  {DEPLOY_BUTTON.label}
                </a>
              </Button>
              <p className="text-muted-foreground text-pretty">{DEPLOY_BUTTON.hint}</p>
            </div>
          )}
        </section>

        <section className="max-w-2xl pb-8">
          <h2 className="text-xl font-semibold tracking-tight">想自己挑功能？交給 AI 建立</h2>
          <p className="mt-2 text-muted-foreground text-pretty">
            選好功能後按「複製給 AI」，貼到 Claude Code、Cursor 等工具。不需要註冊，網站也不會收到你的任何資料。
          </p>
          <noscript>
            <p className="mt-4 rounded-lg border px-4 py-3 text-sm">
              勾選與複製需要 JavaScript。你也可以直接開啟 /llms.txt，選擇現成的組合。
            </p>
          </noscript>
        </section>
        <Builder />
      </main>

      <footer className="mt-20 space-y-1 border-t py-8 text-sm text-muted-foreground">
        <p>
          AI 工具請先讀取{" "}
          <a href="/llms.txt" className="underline underline-offset-4 hover:text-foreground">
            /llms.txt
          </a>
          ，再依其中的步驟建立網站，不需要操作這個頁面。
        </p>
        <p>免費額度查證日期：{SITE.verifiedAt}，申請前請以官方頁面為準。</p>
        <p>靈感來自 Marc Lou 公開分享的技術棧，與本人無關。</p>
      </footer>
    </div>
  );
}
