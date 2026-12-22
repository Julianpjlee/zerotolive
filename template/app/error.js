"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">系統暫時無法使用</h1>
      <p className="text-sm text-muted-foreground">請稍後再試。</p>
      <Button className="w-fit" onClick={() => window.location.reload()}>
        重新整理
      </Button>
    </main>
  );
}
