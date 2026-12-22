"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { authClient } from "@/lib/auth-client";
import { authMessage, authRequest } from "@/lib/auth-messages";

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");

  async function submit(event) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setPending(true);
    const { error } = await authRequest(() =>
      authClient.requestPasswordReset({ email, redirectTo: "/reset-password" }),
    );
    setPending(false);
    setStatus(
      error
        ? authMessage(error)
        : "如果這個信箱已註冊，你會收到重設密碼的連結。沒收到時，請檢查垃圾信匣，或稍後再寄一次。",
    );
  }

  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <Field label="信箱" name="email" type="email" autoComplete="email" />
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "處理中…" : "寄送重設連結"}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const newPassword = new FormData(event.currentTarget).get("password");
    setPending(true);
    setError("");
    const { error } = await authRequest(() => authClient.resetPassword({ newPassword, token }));
    setPending(false);
    if (error) setError(authMessage(error));
    else router.push("/sign-in?ready=1");
  }

  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <Field label="新密碼" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "處理中…" : "設定密碼"}
      </Button>
    </form>
  );
}
