const MESSAGES = {
  INVALID_EMAIL_OR_PASSWORD: "信箱或密碼不正確。如果還沒設定密碼，請用「忘記密碼」重新取得連結",
  EMAIL_NOT_VERIFIED: "信箱尚未驗證，請用「忘記密碼」重新取得連結",
  INVALID_EMAIL: "信箱格式不正確",
  VALIDATION_ERROR: "內容格式不正確，請檢查信箱",
  INVALID_NAME: "請填寫名稱，最多 80 個字",
  PASSWORD_TOO_SHORT: "密碼至少需要 8 個字元",
  PASSWORD_TOO_LONG: "密碼最多 128 個字元",
  INVALID_TOKEN: "連結已失效，請重新申請",
  EMAIL_NOT_CONFIGURED: "網站準備中，還不能註冊或重設密碼",
  EMAIL_SEND_FAILED: "信件寄送失敗，請稍後再試",
  EMAIL_TEST_MODE: "目前還沒開放註冊。如果你是站長，請用你登入 Vercel（或註冊 Resend）的信箱",
  INVALID_ORIGIN: "目前的網址與網站設定不符，請改用正式網址，或檢查 BETTER_AUTH_URL",
  AUTH_UNAVAILABLE: "登入服務暫時無法連線，請稍後再試",
};

export const authMessage = (error) =>
  error.status === 429
    ? "嘗試次數太多，請等一分鐘再試"
    : (MESSAGES[error.code] ?? (error.status >= 500 ? MESSAGES.AUTH_UNAVAILABLE : "操作失敗，請稍後再試"));

// 送出登入相關請求；斷線時也回傳 error，畫面才不會一直停在「處理中」。
export async function authRequest(send) {
  try {
    return await send();
  } catch {
    return { error: { code: "AUTH_UNAVAILABLE" } };
  }
}

// Google 登入失敗時，Better Auth 會帶著 ?error= 回到登入頁。
export const signInNotice = (code) => {
  if (typeof code !== "string" || !code) return "";
  if (code === "access_denied") return "你取消了 Google 登入";
  return "Google 登入沒有完成，請再試一次或改用信箱登入";
};
