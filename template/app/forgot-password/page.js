import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/components/password-forms";

export const metadata = { title: "忘記密碼" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="忘記密碼" description="輸入信箱，我們會寄重設連結給你">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
