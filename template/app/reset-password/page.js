import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/components/password-forms";

// 網址含有一次性連結，不讓瀏覽器把它傳給其他網頁。
export const metadata = { title: "設定密碼", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }) {
  const { token } = await searchParams;

  return (
    <AuthShell title="設定密碼" description="請輸入新的密碼">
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
