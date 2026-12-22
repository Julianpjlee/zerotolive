import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";
import { signInNotice } from "@/lib/auth-messages";

export const metadata = { title: "登入" };
export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }) {
  const { error, ready } = await searchParams;

  return (
    <AuthShell title="登入" description={ready ? "密碼已設定，請登入" : "歡迎回來"}>
      <AuthForm mode="sign-in" googleEnabled={isGoogleEnabled()} notice={signInNotice(error)} />
    </AuthShell>
  );
}
