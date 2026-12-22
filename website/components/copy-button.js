"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label, iconOnly = false, onFail, ...props }) {
  const [result, setResult] = useState(null);
  // 內容改變後，先前的「已複製」就不再成立。
  const status = result?.text === text ? result.status : "idle";

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), result.status === "failed" ? 6000 : 2000);
    return () => clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult({ text, status: "copied" });
    } catch {
      setResult({ text, status: "failed" });
      onFail?.();
    }
  }

  const message = { idle: label, copied: "已複製", failed: "無法複製，請手動選取" }[status];

  return (
    <Button onClick={copy} aria-label={message} title={iconOnly ? message : undefined} {...props}>
      {status === "copied" ? <CheckIcon /> : status === "failed" ? <XIcon className="text-destructive" /> : <CopyIcon />}
      {iconOnly ? (
        <span className="sr-only" aria-live="polite">
          {status === "idle" ? "" : message}
        </span>
      ) : (
        <span aria-live="polite">{message}</span>
      )}
    </Button>
  );
}
