import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/components/password-forms";

export const metadata = { title: "重設密碼" };

export default async function ResetPasswordPage({ searchParams }) {
  const { token } = await searchParams;

  return (
    <AuthShell title="重設密碼" description="請輸入新的密碼">
      {typeof token === "string" ? (
        <ResetPasswordForm token={token} />
      ) : (
        <Link href="/forgot-password" className="text-sm underline underline-offset-4">
          連結已失效，重新申請
        </Link>
      )}
    </AuthShell>
  );
}
