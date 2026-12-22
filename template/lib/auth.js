import "server-only";
import { after } from "next/server";
import { MongoClient } from "mongodb";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { sendEmail } from "./email";

const https = (host) => (host ? `https://${host}` : undefined);

function siteUrls() {
  const { BETTER_AUTH_URL, VERCEL_ENV, VERCEL_URL, VERCEL_BRANCH_URL, VERCEL_PROJECT_PRODUCTION_URL } =
    process.env;
  const production = https(VERCEL_PROJECT_PRODUCTION_URL);
  const preview = https(VERCEL_BRANCH_URL) ?? https(VERCEL_URL);
  // 預覽版一律用自己的網址，避免驗證信把使用者導到正式站。
  const baseURL =
    VERCEL_ENV === "preview"
      ? preview
      : BETTER_AUTH_URL || production || "http://localhost:3000";
  const trustedOrigins = [baseURL, https(VERCEL_URL), https(VERCEL_BRANCH_URL)].filter(Boolean);
  return { baseURL, trustedOrigins };
}

function createAuth() {
  const { MONGODB_URI, BETTER_AUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!MONGODB_URI) throw new Error("缺少環境變數 MONGODB_URI");
  if (!BETTER_AUTH_SECRET) throw new Error("缺少環境變數 BETTER_AUTH_SECRET");

  // 登入資料由 Better Auth 專用的連線管理，不經過 Mongoose。
  const client = new MongoClient(MONGODB_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });

  return betterAuth({
    ...siteUrls(),
    secret: BETTER_AUTH_SECRET,
    database: mongodbAdapter(client.db(), { client }),
    rateLimit: { enabled: process.env.NODE_ENV === "production", storage: "database" },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        after(() =>
          sendEmail({ to: user.email, subject: "重設密碼", text: `點此重設密碼：\n${url}` }),
        );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        after(() =>
          sendEmail({ to: user.email, subject: "驗證你的信箱", text: `點此完成驗證：\n${url}` }),
        );
      },
    },
    socialProviders:
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        ? { google: { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET } }
        : {},
    plugins: [nextCookies()],
  });
}

// 延遲建立：還沒設定環境變數時，首頁和建置流程仍可正常運作。
export function getAuth() {
  return (globalThis.__auth ??= createAuth());
}

export const isGoogleEnabled = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
