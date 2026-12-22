import "server-only";
import { Resend } from "resend";

const isProduction = () => process.env.NODE_ENV === "production";

// 正式模式一定要設定寄信，否則 sendEmail() 會拋錯，註冊頁也會停用。
export const isEmailEnabled = () =>
  !isProduction() || Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export async function sendEmail({ to, subject, text }) {
  if (!isEmailEnabled()) throw new Error("缺少環境變數 RESEND_API_KEY 或 EMAIL_FROM");

  if (!process.env.RESEND_API_KEY) {
    // 本機開發沒有金鑰時，直接把信件內容印在終端機。
    console.log(`\n[開發模式信件] 收件人：${to}\n主旨：${subject}\n${text}\n`);
    return;
  }

  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.EMAIL_FROM || "onboarding@resend.dev",
    to,
    subject,
    text,
  });
  if (error) throw new Error(`寄信失敗：${error.message}`);
}
