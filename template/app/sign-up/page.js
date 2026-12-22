import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { isGoogleEnabled } from "@/lib/auth";
import { isEmailEnabled } from "@/lib/email";

export const metadata = { title: "建立帳號" };
export const dynamic = "force-dynamic";

export default function SignUpPage() {
  const emailEnabled = isEmailEnabled();
  const description = emailEnabled ? "我們會寄信給你，由你設定密碼" : "目前只開放使用 Google 建立帳號";

  return (
    <AuthShell title="建立帳號" description={isGoogleEnabled() || emailEnabled ? description : "目前無法建立帳號"}>
      <AuthForm mode="sign-up" googleEnabled={isGoogleEnabled()} emailEnabled={emailEnabled} />
    </AuthShell>
  );
}
