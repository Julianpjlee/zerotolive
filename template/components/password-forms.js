"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { authClient } from "@/lib/auth-client";

export function ForgotPasswordForm() {
  const [status, setStatus] = useState("");

  async function submit(event) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setStatus(error ? "操作失敗，請稍後再試" : "如果這個信箱已註冊，你會收到重設密碼的連結。");
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="信箱" name="email" type="email" autoComplete="email" />
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      <Button type="submit">寄送重設連結</Button>
    </form>
  );
}

export function ResetPasswordForm({ token }) {
  const router = useRouter();
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const newPassword = new FormData(event.currentTarget).get("password");
    const { error } = await authClient.resetPassword({ newPassword, token });
    if (error) setError("連結已失效，請重新申請");
    else router.push("/sign-in");
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="新密碼" name="password" type="password" minLength={8} autoComplete="new-password" />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit">更新密碼</Button>
    </form>
  );
}
