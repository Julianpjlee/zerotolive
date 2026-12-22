"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label, iconOnly = false, ...props }) {
  const [status, setStatus] = useState("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  const message = { idle: label, copied: "已複製", failed: "無法複製，請手動選取" }[status];

  return (
    <Button onClick={copy} aria-label={message} title={iconOnly ? message : undefined} {...props}>
      {status === "copied" ? <CheckIcon /> : <CopyIcon />}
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
