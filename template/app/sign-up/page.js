import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";

export const metadata = { title: "建立帳號" };
export const dynamic = "force-dynamic";

export default function SignUpPage() {
  return (
    <AuthShell title="建立帳號" description="註冊後需先驗證信箱">
      <AuthForm mode="sign-up" googleEnabled={isGoogleEnabled()} />
    </AuthShell>
  );
}
