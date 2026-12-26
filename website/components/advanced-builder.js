"use client";

import { useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Builder } from "@/components/builder";
import { cn } from "@/lib/utils";

// 自己挑功能是給會用 AI 寫程式工具的人，預設收起來，不搶「一鍵部署」的注意力。
export function AdvancedBuilder() {
  const [open, setOpen] = useState(false);
  // 展開過就保留，收起來再打開時，勾選的內容還在。
  const [mounted, setMounted] = useState(false);

  function toggle() {
    setMounted(true);
    setOpen(!open);
  }

  return (
    <section id="advanced" className="scroll-mt-6 rounded-2xl border bg-card/50">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="advanced-panel"
        onClick={toggle}
        className="flex w-full items-center gap-4 rounded-2xl px-5 py-5 text-left outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring sm:px-8"
      >
        <span className="min-w-0 flex-1">
          <h2 className="font-semibold">自己挑功能</h2>
          <span className="mt-1 block text-sm text-muted-foreground">
            會用 Claude Code、Cursor 的人：勾選收款、影片、客服等功能，複製一段文字交給 AI 建立。
          </span>
        </span>
        <ChevronDownIcon className={cn("size-5 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      <div id="advanced-panel" hidden={!open} className="border-t px-5 py-8 sm:px-8">
        {mounted && <Builder active={open} />}
      </div>
      <noscript>
        <p className="border-t px-5 py-4 text-sm sm:px-8">
          勾選與複製需要 JavaScript。你也可以直接開啟 /llms.txt，選擇現成的組合。
        </p>
      </noscript>
    </section>
  );
}
