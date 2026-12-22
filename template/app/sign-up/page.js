import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";
import { isEmailEnabled } from "@/lib/email";

export const metadata = { title: "建立帳號" };
export const dynamic = "force-dynamic";

export default function SignUpPage() {
  return (
    <AuthShell title="建立帳號" description="我們會寄信給你，由你設定密碼">
      <AuthForm mode="sign-up" googleEnabled={isGoogleEnabled()} emailEnabled={isEmailEnabled()} />
    </AuthShell>
  );
}
