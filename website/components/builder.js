"use client";

import { useEffect, useState } from "react";
import { ArrowDownIcon } from "lucide-react";
import { OutputPanel } from "@/components/output-panel";
import { StackPicker } from "@/components/stack-picker";
import { changeNotice, presetSelection } from "@/lib/generate";
import { PRESETS } from "@/lib/stack-config";

// 手機版的產出內容在很下方，用固定按鈕直接跳過去；看得到產出時就隱藏。
function ResultLink() {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) =>
      setHidden(entry.isIntersecting || entry.boundingClientRect.top < 0),
    );
    observer.observe(document.getElementById("result"));
    return () => observer.disconnect();
  }, []);

  if (hidden) return null;
  return (
    <a
      href="#result"
      className="fixed right-4 bottom-4 z-10 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-medium text-primary-foreground shadow-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring lg:hidden"
    >
      查看結果
      <ArrowDownIcon className="size-4" />
    </a>
  );
}

// 勾選狀態只存在記憶體，重新整理就會回到預設。
// active：收起來時不顯示「查看結果」。
export function Builder({ active = true }) {
  const [selection, setSelection] = useState(() => presetSelection(PRESETS[0]));
  const [notice, setNotice] = useState({ id: null, text: "" });

  // id 是使用者點的工具；套用快速模板時沒有 id。
  function change(next, id = null) {
    setNotice({ id, text: id ? changeNotice(selection, next, id) : "" });
    setSelection(next);
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
      <StackPicker selection={selection} notice={notice} onChange={change} />
      <OutputPanel selection={selection} />
      {active && <ResultLink />}
    </div>
  );
}
