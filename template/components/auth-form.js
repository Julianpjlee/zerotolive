"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/field";
import { authClient } from "@/lib/auth-client";
import { authMessage } from "@/lib/auth-messages";

export function AuthForm({ mode, googleEnabled, emailEnabled = true, notice = "" }) {
  const isSignUp = mode === "sign-up";
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(notice);
  const [sentTo, setSentTo] = useState("");

  async function submit(event) {
    event.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError("");

    // 註冊時不收密碼：密碼由信箱主人點開信中連結後設定。
    const { error } = isSignUp
      ? await authClient.$fetch("/sign-up/email", { method: "POST", body: { name, email, password: "" } })
      : await authClient.signIn.email({ email, password });

    setPending(false);
    if (error) setError(authMessage(error));
    else if (isSignUp) setSentTo(email);
    else {
      router.push("/dashboard");
      router.refresh();
    }
  }

  async function signInWithGoogle() {
    setError("");
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/dashboard",
      errorCallbackURL: "/sign-in",
    });
    if (error) setError(authMessage(error));
  }

  if (sentTo) {
    return (
      <div className="grid gap-4 text-sm">
        <p role="status" className="break-words">
          已寄信到 {sentTo}。請點信中的連結設定密碼，完成後就能登入。
        </p>
        <p className="text-muted-foreground">沒收到？請先檢查垃圾信匣，再重新寄送。</p>
        <Button type="button" variant="outline" onClick={() => setSentTo("")}>
          重新填寫並寄送
        </Button>
      </div>
    );
  }

  const showForm = !isSignUp || emailEnabled;

  return (
    <div className="grid gap-5">
      {!showForm && (
        <p role="alert" className="text-sm text-destructive">
          {authMessage({ code: "EMAIL_NOT_CONFIGURED" })}
        </p>
      )}
      {showForm && (
        // method="post"：關閉 JavaScript 時也不會把密碼放進網址。
        <form method="post" onSubmit={submit} className="grid gap-4">
          {isSignUp && <Field label="名稱" name="name" autoComplete="name" maxLength={80} />}
          <Field label="信箱" name="email" type="email" autoComplete="email" />
          {!isSignUp && (
            <Field label="密碼" name="password" type="password" autoComplete="current-password" />
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? "處理中…" : isSignUp ? "寄送註冊信" : "登入"}
          </Button>
        </form>
      )}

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
