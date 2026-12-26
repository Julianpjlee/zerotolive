import {
  ArrowRightIcon,
  CheckIcon,
  DatabaseIcon,
  LayoutDashboardIcon,
  MailIcon,
  RocketIcon,
  UserRoundCheckIcon,
} from "lucide-react";
import { AdvancedBuilder } from "@/components/advanced-builder";
import { ThemeToggle } from "@/components/theme-toggle";
import { officialLinks } from "@/lib/generate";
import { DEPLOY_BUTTON, SITE } from "@/lib/stack-config";

const LINKS = officialLinks();

const PROMISES = ["免費開始", "不用信用卡", "不用寫程式"];

const STEPS = [
  { title: "按「一鍵部署」", text: "跳到 Vercel，用 GitHub 帳號登入（沒有可以當場免費註冊），資料庫選免費方案，照畫面按確認。" },
  { title: "網站自動上線", text: "幾分鐘後，你會拿到一個自己的網址，資料庫也一起建好。" },
  { title: "跟 AI 說你想做什麼", text: "在新網站上寫一句話，複製後貼給 Claude Code 這類 AI 工具，它會幫你改成你要的樣子。" },
];

const INCLUDED = [
  { icon: UserRoundCheckIcon, title: "會員登入", text: "註冊、登入、忘記密碼的頁面都做好了，需要時再開啟。" },
  { icon: DatabaseIcon, title: "資料庫", text: "自動建立，每個人只看得到自己的資料。" },
  { icon: MailIcon, title: "寄信", text: "驗證信與通知信，需要時再開啟。" },
  { icon: LayoutDashboardIcon, title: "好看的介面", text: "按鈕、表單、深淺色都準備好了。" },
];

function DeployButton({ className = "" }) {
  if (!LINKS.deploy) return null;
  return (
    <a
      href={LINKS.deploy}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-brand px-8 text-lg font-semibold text-brand-foreground shadow-lg shadow-brand/25 outline-none transition hover:brightness-110 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${className}`}
    >
      <RocketIcon className="size-5" />
      {DEPLOY_BUTTON.label}
      <ArrowRightIcon className="size-5" />
    </a>
  );
}

export default function HomePage() {
  return (
    <div className="relative">
      <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 -z-10 h-[36rem]" />
      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <header className="flex h-16 items-center justify-between">
          <span className="text-lg font-semibold tracking-tight">{SITE.name}</span>
          <ThemeToggle />
        </header>

        <main>
          <section className="flex flex-col items-center pt-14 pb-20 text-center sm:pt-24 sm:pb-28">
            <h1 className="max-w-3xl text-4xl leading-tight font-bold tracking-tight text-balance sm:text-6xl sm:leading-tight">
              <span className="inline-block">按一下，</span>
              <span className="inline-block">你的網站就上線</span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-muted-foreground text-balance sm:text-xl">
              會員登入、資料庫都先幫你準備好。上線後，再跟 AI 說你想做什麼。
            </p>
            <DeployButton className="mt-10" />
            <ul className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {PROMISES.map((promise) => (
                <li key={promise} className="flex items-center gap-1.5">
                  <CheckIcon className="size-4 text-free" />
                  {promise}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="steps-title" className="pb-20 sm:pb-28">
            <h2 id="steps-title" className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
              三個步驟
            </h2>
            <ol className="mt-10 grid gap-4 sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="rounded-2xl border bg-card/50 p-6">
                  <span className="flex size-9 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">
                    {index + 1}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
                  <p className="mt-2 text-muted-foreground text-pretty">{step.text}</p>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="included-title" className="pb-20 sm:pb-28">
            <h2 id="included-title" className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
              已經幫你準備好
            </h2>
            <ul className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {INCLUDED.map(({ icon: Icon, title, text }) => (
                <li key={title}>
                  <Icon className="size-6" />
                  <h3 className="mt-3 font-semibold">{title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground text-pretty">{text}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col items-center rounded-3xl border bg-card/50 px-6 py-14 text-center">
            <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">現在就把網站架起來</h2>
            <p className="mt-3 text-muted-foreground text-balance">{DEPLOY_BUTTON.hint}</p>
            <DeployButton className="mt-8" />
          </section>

          <div className="mt-20 sm:mt-28">
            <AdvancedBuilder />
          </div>
        </main>

        <footer className="mt-16 space-y-1 border-t py-8 text-sm text-muted-foreground">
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
    </div>
  );
}
