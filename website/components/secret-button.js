"use client";

import { useState } from "react";
import { CheckIcon, KeyRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

// 密鑰只在瀏覽器裡產生：不儲存、不傳送，也不會寫進網址。
function randomSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes));
}

export function SecretButton() {
  const [state, setState] = useState({ status: "idle", secret: "" });

  async function generate() {
    const secret = randomSecret();
    try {
      await navigator.clipboard.writeText(secret);
      setState({ status: "copied", secret: "" });
    } catch {
      // 無法寫入剪貼簿時才顯示，讓使用者手動複製。
      setState({ status: "manual", secret });
    }
  }

  return (
    <span className="mt-2 grid gap-2">
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={generate}>
        {state.status === "copied" ? <CheckIcon /> : <KeyRoundIcon />}
        <span aria-live="polite">
          {state.status === "copied" ? "已複製新的密鑰，再按一次會換一組" : "產生登入密鑰並複製"}
        </span>
      </Button>
      {state.status === "manual" && (
        <input
          readOnly
          aria-label="登入密鑰，請手動複製"
          value={state.secret}
          onFocus={(event) => event.currentTarget.select()}
          className="w-full rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      )}
    </span>
  );
}
