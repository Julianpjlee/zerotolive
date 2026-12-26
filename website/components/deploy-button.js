"use client";

import { useId, useState } from "react";
import { ArrowRightIcon, RocketIcon } from "lucide-react";

// Vercel 的畫面只有英文，所以先在這裡用中文說完，再帶使用者過去。
const CLICKS = [
  { label: "Create", text: "名字已經幫你填好" },
  { label: "免費方案", text: "資料庫選 $0 那一個" },
  { label: "Deploy", text: "等幾分鐘就上線" },
];

const button =
  "inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-brand px-8 text-lg font-semibold text-brand-foreground shadow-lg shadow-brand/25 outline-none transition hover:brightness-110 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

// 名字只用小寫英數與連字號，GitHub 與 Vercel 都接受；加亂數避免和使用者既有的專案撞名。
function siteName() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `my-site-${Array.from(bytes, (byte) => (byte % 36).toString(36)).join("")}`;
}

export function DeployButton({ href, label, className = "" }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  if (!href) return null;

  function go(event) {
    const url = new URL(href);
    const name = siteName();
    url.searchParams.set("project-name", name);
    url.searchParams.set("repository-name", name);
    event.currentTarget.href = url.href;
  }

  return (
    <div className={`flex flex-col items-center ${className}`}>
      {open ? null : (
        <button type="button" className={button} aria-expanded="false" aria-controls={panel} onClick={() => setOpen(true)}>
          <RocketIcon className="size-5" />
          {label}
          <ArrowRightIcon className="size-5" />
        </button>
      )}
      <div id={panel} hidden={!open} className="w-full max-w-xl rounded-2xl border bg-card p-6 text-left shadow-lg">
        <p className="text-lg font-semibold">接下來的畫面是英文的，只要按 3 個按鈕</p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {CLICKS.map((click, index) => (
            <li key={click.label} className="rounded-xl border bg-background p-3">
              <span className="text-xs text-muted-foreground">第 {index + 1} 下</span>
              <span className="mt-1 block rounded-md bg-foreground px-2 py-1.5 text-center text-sm font-semibold text-background">
                {click.label}
              </span>
              <span className="mt-2 block text-sm text-muted-foreground">{click.text}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-muted-foreground">第一次使用會先請你用 GitHub 登入，沒有帳號可以當場免費註冊。</p>
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={go} className={`${button} mt-5 w-full`}>
          知道了，開始
          <ArrowRightIcon className="size-5" />
        </a>
      </div>
      <noscript>
        <a href={href} target="_blank" rel="noopener noreferrer" className="mt-3 text-sm underline underline-offset-4">
          直接前往 Vercel
        </a>
      </noscript>
    </div>
  );
}
