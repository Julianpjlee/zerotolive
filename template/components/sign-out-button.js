"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { authRequest } from "@/lib/auth-messages";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setPending(true);
    setFailed(false);
    const { error } = await authRequest(() => authClient.signOut());
    setPending(false);
    // 沒有成功登出就留在原頁，避免使用者以為已經登出。
    if (error) return setFailed(true);
    router.push("/");
    router.refresh();
  }

  return (
    <div className="grid shrink-0 justify-items-end gap-1">
      <Button variant="outline" size="sm" disabled={pending} onClick={signOut}>
        登出
      </Button>
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          登出失敗，請再試一次
        </p>
      )}
    </div>
  );
}
