import "server-only";
import { Resend } from "resend";

export async function sendEmail({ to, subject, text }) {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    if (process.env.NODE_ENV === "production") throw new Error("缺少環境變數 RESEND_API_KEY");
    // 本機開發沒有金鑰時，直接把信件內容印在終端機。
    console.log(`\n[開發模式信件] 收件人：${to}\n主旨：${subject}\n${text}\n`);
    return;
  }

  const { error } = await new Resend(apiKey).emails.send({
    from: process.env.EMAIL_FROM || "onboarding@resend.dev",
    to,
    subject,
    text,
  });
  if (error) throw new Error(`寄信失敗：${error.message}`);
}
