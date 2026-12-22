"use client";

import { useState } from "react";
import { OutputPanel } from "@/components/output-panel";
import { ZeroToLiveer } from "@/components/stack-picker";
import { presetSelection } from "@/lib/generate";
import { PRESETS } from "@/lib/stack-config";

// 勾選狀態只存在記憶體，重新整理就會回到預設。
export function Builder() {
  const [selection, setSelection] = useState(() => presetSelection(PRESETS[0]));

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
      <ZeroToLiveer selection={selection} onChange={setSelection} />
      <OutputPanel selection={selection} />
    </div>
  );
}
