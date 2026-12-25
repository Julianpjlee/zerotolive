"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { IDEA_MAX, startPrompt } from "@/lib/start-prompt";

// 起始畫面：寫一句話，複製一段指示交給 AI。內容只留在瀏覽器，不會送到任何地方。
export function StartForm({ repo, membersOpen }) {
  const [idea, setIdea] = useState("");
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");

  async function copy() {
    const text = startPrompt({ idea, origin: window.location.origin, repo, membersOpen });
    try {
      await navigator.clipboard.writeText(text);
      setManual("");
      setCopied(true);
    } catch {
      // 瀏覽器不讓複製時，改成顯示出來讓使用者自己複製。
      setCopied(false);
      setManual(text);
    }
  }

  return (
    <div className="grid gap-3">
      <label htmlFor="idea" className="sr-only">
        你想做什麼
      </label>
      <textarea
        id="idea"
        rows={3}
        maxLength={IDEA_MAX}
        value={idea}
        onChange={(event) => {
          setIdea(event.target.value);
          setCopied(false);
          setManual("");
        }}
        placeholder="例如：幫社團收活動報名的網站"
        className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring dark:bg-input/30"
      />
      <Button type="button" size="lg" className="justify-self-start" onClick={copy}>
        複製給 AI
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {copied
          ? "複製好了。貼到 Claude Code、Cursor 等 AI 工具，它會接著幫你做。"
          : manual
            ? "沒辦法自動複製。請自己複製下面這段文字，貼到 AI 工具。"
            : "把複製的文字貼到 Claude Code、Cursor 這類 AI 工具，它會幫你改這個網站。還沒想好也可以直接按。"}
      </p>
      <p className="text-sm text-muted-foreground">
        還沒有這類工具？
        <a href="https://claude.ai/code" target="_blank" rel="noopener noreferrer" className="underline">
          Claude Code 網頁版
        </a>
        不用安裝，用瀏覽器就能開始。
      </p>
      {manual && (
        <textarea
          readOnly
          rows={8}
          value={manual}
          aria-label="請自己複製這段文字"
          onFocus={(event) => event.target.select()}
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
        />
      )}
    </div>
  );
}
