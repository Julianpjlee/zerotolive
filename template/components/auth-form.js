"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { authClient } from "@/lib/auth-client";

const ERROR_MESSAGES = {
  INVALID_EMAIL_OR_PASSWORD: "信箱或密碼不正確",
  EMAIL_NOT_VERIFIED: "信箱尚未驗證，我們已重新寄出驗證信",
  PASSWORD_TOO_SHORT: "密碼至少需要 8 個字元",
};

const messageOf = (error) => ERROR_MESSAGES[error.code] ?? "操作失敗，請稍後再試";

export function AuthForm({ mode, googleEnabled }) {
  const isSignUp = mode === "sign-up";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");

  async function submit(event) {
    event.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError("");

    const { error } = isSignUp
      ? await authClient.signUp.email({ name, email, password, callbackURL: "/dashboard" })
      : await authClient.signIn.email({ email, password, callbackURL: "/dashboard" });

    setPending(false);
    if (error) setError(messageOf(error));
    else if (isSignUp) setSentTo(email);
  }

  async function signInWithGoogle() {
    setError("");
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/dashboard" });
    if (error) setError(messageOf(error));
  }

  if (sentTo) {
    return (
      <p role="status" className="text-sm">
        如果 {sentTo} 可以註冊，你會收到一封驗證信。點擊信中的連結即可登入。
      </p>
    );
  }

  return (
    <div className="grid gap-5">
      <form onSubmit={submit} className="grid gap-4">
        {isSignUp && <Field label="名稱" name="name" autoComplete="name" maxLength={80} />}
        <Field label="信箱" name="email" type="email" autoComplete="email" />
        <Field
          label="密碼"
          name="password"
          type="password"
          minLength={8}
          autoComplete={isSignUp ? "new-password" : "current-password"}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "處理中…" : isSignUp ? "註冊" : "登入"}
        </Button>
      </form>

      {googleEnabled && (
        <Button type="button" variant="outline" onClick={signInWithGoogle}>
          使用 Google 繼續
        </Button>
      )}

      <div className="flex justify-between text-sm text-muted-foreground">
        <Link className="underline-offset-4 hover:underline" href={isSignUp ? "/sign-in" : "/sign-up"}>
          {isSignUp ? "已有帳號？登入" : "還沒有帳號？註冊"}
        </Link>
        {!isSignUp && (
          <Link className="underline-offset-4 hover:underline" href="/forgot-password">
            忘記密碼
          </Link>
        )}
      </div>
    </div>
  );
}
