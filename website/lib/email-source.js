// 從零建立且不使用 Resend 時，要附給 AI 的 lib/email.js。介面必須與範本的 lib/email.js 相同。

export const MAILGUN_EMAIL = `import "server-only";
import Mailgun from "mailgun.js";

const isProduction = () => process.env.NODE_ENV === "production";
const isConfigured = () =>
  Boolean(process.env.MAILGUN_API_KEY && process.env.MAILGUN_DOMAIN && process.env.EMAIL_FROM);

// 正式模式一定要設定寄信，否則 sendEmail() 會拋錯，註冊頁也會停用。
export const isEmailEnabled = () => !isProduction() || isConfigured();

// Mailgun 沒有只能寄給自己的測試階段。
export const isEmailTestMode = () => false;

export async function sendEmail({ to, subject, text }) {
  if (!isEmailEnabled()) {
    throw new Error("缺少環境變數 MAILGUN_API_KEY、MAILGUN_DOMAIN 或 EMAIL_FROM");
  }

  if (!isConfigured()) {
    // 本機開發沒有金鑰時，直接把信件內容印在終端機。
    console.log(\`\\n[開發模式信件] 收件人：\${to}\\n主旨：\${subject}\\n\${text}\\n\`);
    return;
  }

  const client = new Mailgun(FormData).client({
    username: "api",
    key: process.env.MAILGUN_API_KEY,
    url: process.env.MAILGUN_API_URL || "https://api.mailgun.net",
  });
  try {
    await client.messages.create(process.env.MAILGUN_DOMAIN, {
      from: process.env.EMAIL_FROM,
      to,
      subject,
      text,
    });
  } catch (error) {
    // 只留下狀態與訊息，避免把含有金鑰的請求內容寫進紀錄。
    throw new Error(\`寄信失敗：\${error.status ?? ""} \${error.details ?? error.message}\`);
  }
}
`;

export const NO_EMAIL = `import "server-only";

// 這個網站沒有寄信服務，因此信箱註冊與重設密碼一律停用。
export const isEmailEnabled = () => false;
export const isEmailTestMode = () => false;

export async function sendEmail() {
  throw new Error("這個網站沒有設定寄信服務");
}
`;
