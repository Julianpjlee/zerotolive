import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";

export const metadata = { title: "登入" };
export const dynamic = "force-dynamic";

export default function SignInPage() {
  return (
    <AuthShell title="登入" description="歡迎回來">
      <AuthForm mode="sign-in" googleEnabled={isGoogleEnabled()} />
    </AuthShell>
  );
}
