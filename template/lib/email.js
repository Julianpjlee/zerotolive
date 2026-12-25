import "server-only";
import { Resend } from "resend";

// Resend 提供的測試寄件人：不用驗證網域，但只能寄到 Resend 帳號本人的信箱。
const TEST_FROM = "onboarding@resend.dev";

const isProduction = () => process.env.NODE_ENV === "production";

// 正式模式一定要設定寄信，否則 sendEmail() 會拋錯，註冊頁也會停用。
export const isEmailEnabled = () => !isProduction() || Boolean(process.env.RESEND_API_KEY);

// 還沒設定自己的寄件人：信只會寄到站長自己的信箱，其他人還不能註冊。
export const isEmailTestMode = () =>
  Boolean(process.env.RESEND_API_KEY) && (process.env.EMAIL_FROM || TEST_FROM).includes("@resend.dev");

export async function sendEmail({ to, subject, text }) {
  if (!isEmailEnabled()) throw new Error("缺少環境變數 RESEND_API_KEY");

  if (!process.env.RESEND_API_KEY) {
    // 本機開發沒有金鑰時，直接把信件內容印在終端機。
    console.log(`\n[開發模式信件] 收件人：${to}\n主旨：${subject}\n${text}\n`);
    return;
  }

  // 沒有設定 EMAIL_FROM 時使用測試寄件人，站長可以先用自己的信箱試用。
  const from = process.env.EMAIL_FROM || TEST_FROM;
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({ from, to, subject, text });
  if (!error) return;

  if (error.statusCode === 403 && from.includes("@resend.dev")) {
    const failure = new Error(
      "寄信失敗：還沒驗證網域，目前只能寄到你註冊 Resend 的那個信箱。" +
        "要讓其他人收到信，請到 https://resend.com/domains 驗證網域，再把 EMAIL_FROM 設成該網域的寄件人",
    );
    failure.code = "EMAIL_TEST_MODE";
    throw failure;
  }
  throw new Error(`寄信失敗：${error.message}`);
}
