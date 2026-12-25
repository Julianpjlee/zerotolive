import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { MongoClient } from "mongodb";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { authSecret } from "./auth-secret";
import { databaseOptions } from "./db/name";
import { isEmailEnabled, sendEmail } from "./email";

const NAME_MAX = 80;
const LINK_MINUTES = 60;
const SIGN_UP_FIELDS = ["name", "email", "password"];

const https = (host) => (host ? `https://${host}` : undefined);
const isLocal = (url) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url ?? "");

// 正式網站卻沒有設定網址時，只有本機可以寄信與使用 Google 登入，避免連結指向 localhost。
const isLocalRequest = (headers) => isLocal(`http://${headers?.get("host")}`);

// 同時接受有 www 與沒有 www 的網址。
function withWww(url) {
  const { protocol, host } = new URL(url);
  return [url, `${protocol}//${host.startsWith("www.") ? host.slice(4) : `www.${host}`}`];
}

function siteUrls() {
  const { BETTER_AUTH_URL, VERCEL_ENV, VERCEL_URL, VERCEL_BRANCH_URL, VERCEL_PROJECT_PRODUCTION_URL } =
    process.env;
  const vercelHosts = [https(VERCEL_URL), https(VERCEL_BRANCH_URL)].filter(Boolean);

  // 預覽版一律用自己的網址，避免信中的連結把使用者導到正式站。
  if (VERCEL_ENV === "preview" && vercelHosts.length > 0) {
    return { baseURL: vercelHosts.at(-1), trustedOrigins: vercelHosts };
  }

  const production =
    (isLocal(BETTER_AUTH_URL) ? undefined : BETTER_AUTH_URL) || https(VERCEL_PROJECT_PRODUCTION_URL);
  if (production) {
    return { baseURL: production, trustedOrigins: [...withWww(production), ...vercelHosts] };
  }

  // 本機：3000 被占用時 Next.js 會換連接埠，所以接受任何本機連接埠。
  return {
    baseURL: {
      allowedHosts: ["localhost:*", "127.0.0.1:*"],
      protocol: "http",
      fallback: "http://localhost:3000",
    },
  };
}

// 登入資料由 Better Auth 專用的連線管理，不經過 Mongoose。
function connectClient() {
  globalThis.__authClient ??= new MongoClient(process.env.MONGODB_URI, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 8000,
  })
    .connect()
    .catch((error) => {
      globalThis.__authClient = undefined;
      throw error;
    });
  return globalThis.__authClient;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const passwordLink = (origin, token) => `${origin}/reset-password?token=${encodeURIComponent(token)}`;

const limitProfile = async (user) => ({
  data: {
    ...user,
    ...(typeof user.name === "string" && { name: user.name.trim().slice(0, NAME_MAX) }),
    ...(typeof user.image === "string" && user.image.length > 2048 && { image: null }),
  },
});

// 只有信箱註冊可以建立未驗證的帳號。Google 等登入方式回報「信箱未驗證」時一律不建立，
// 否則別人可以先用你的信箱建立帳號，等你啟用後再用同一個 Google 帳號登入。
const createProfile = async (user, ctx) =>
  !user.emailVerified && ctx?.path !== "/sign-up/email" ? false : limitProfile(user);

/**
 * 註冊流程：只收姓名與信箱，密碼由信箱主人點開信中連結後自己設定。
 * 這樣別人就算先用你的信箱註冊，也永遠不會知道可以登入的密碼。
 */
const beforeAuth = createAuthMiddleware(async (ctx) => {
  const needsEmail = ctx.path === "/sign-up/email" || ctx.path === "/request-password-reset";
  if (needsEmail && !isEmailEnabled()) {
    throw new APIError("SERVICE_UNAVAILABLE", { code: "EMAIL_NOT_CONFIGURED", message: "Email is not configured" });
  }
  const needsSiteUrl = needsEmail || ctx.path === "/sign-in/social";
  if (needsSiteUrl && typeof siteUrls().baseURL !== "string" && !isLocalRequest(ctx.headers)) {
    console.error("缺少環境變數 BETTER_AUTH_URL，無法寄信或使用 Google 登入");
    throw new APIError("FORBIDDEN", { code: "INVALID_ORIGIN", message: "BETTER_AUTH_URL is not configured" });
  }
  if (ctx.path !== "/sign-up/email") return;

  // Better Auth 會合併原本的內容，所以多餘的欄位要直接拒絕，不能只是忽略。
  if (Object.keys(ctx.body ?? {}).some((key) => !SIGN_UP_FIELDS.includes(key))) {
    throw new APIError("BAD_REQUEST", { code: "INVALID_FIELDS", message: "Unexpected fields" });
  }
  const name = typeof ctx.body?.name === "string" ? ctx.body.name.trim() : "";
  if (!name || name.length > NAME_MAX) {
    throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Invalid name" });
  }
  // 不採用請求中的密碼，改用沒有人知道的隨機密碼。
  // 名稱先放信箱的前半段，等信箱主人點開信中連結後才換成那一次填寫的名稱，別人就無法替他取名。
  ctx.context.signUpName = name;
  const placeholder = String(ctx.body.email).split("@")[0];
  return {
    context: { body: { name: placeholder, email: ctx.body.email, password: randomBytes(32).toString("base64url") } },
  };
});

const afterAuth = createAuthMiddleware(async (ctx) => {
  if (ctx.path === "/reset-password") return applySignUpName(ctx);
  if (ctx.path !== "/sign-up/email") return;
  const { returned, internalAdapter, baseURL } = ctx.context;
  // 同一個新信箱同時送出多次時，後面幾次會建立失敗；帳號其實已存在，照一般流程處理才不會洩漏差異。
  const isDuplicate = returned?.body?.code === "FAILED_TO_CREATE_USER";
  if (returned instanceof Error && !isDuplicate) return;

  const findUser = () => internalAdapter.findUserByEmail(ctx.body.email.toLowerCase());
  let found = await findUser();
  // 同時送出時，另一個請求可能還沒寫完，稍等一下再找。
  for (let tries = 0; isDuplicate && !found?.user && tries < 20; tries += 1) {
    await wait(100);
    found = await findUser();
  }
  if (!found?.user) {
    console.error("註冊後找不到帳號");
    throw new APIError("INTERNAL_SERVER_ERROR", { code: "SIGN_UP_FAILED", message: "Failed to sign up" });
  }
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + LINK_MINUTES * 60_000);
  await internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: found.user.id,
    expiresAt,
  });
  if (!found.user.emailVerified) {
    await internalAdapter.createVerificationValue({
      identifier: `sign-up-name:${token}`,
      value: `${found.user.id}:${ctx.context.signUpName}`,
      expiresAt,
    });
  }
  try {
    // 新信箱與已註冊的信箱都會寄信並等待結果，所以寄送失敗可以如實回報。
    await sendEmail({
      to: found.user.email,
      subject: "設定密碼並啟用帳號",
      text: [
        "有人用這個信箱申請帳號。如果是你，請點以下連結設定密碼，完成後就能登入：",
        passwordLink(new URL(baseURL).origin, token),
        `連結 ${LINK_MINUTES} 分鐘內有效。如果你已經有帳號，這個連結會重設密碼。`,
        "不是你本人申請的話，請忽略這封信，不要點連結。",
      ].join("\n\n"),
    });
  } catch (error) {
    console.error("註冊信寄送失敗", error);
    // 寄信服務還在測試模式：只有站長自己的信箱收得到，如實告訴訪客，不要讓他一直重試。
    if (error?.code === "EMAIL_TEST_MODE") {
      throw new APIError("FORBIDDEN", { code: "EMAIL_TEST_MODE", message: "Email is in test mode" });
    }
    throw new APIError("BAD_GATEWAY", { code: "EMAIL_SEND_FAILED", message: "Failed to send email" });
  }
  // 不論信箱是否已註冊，都回傳相同內容。直接回傳 Response，才不會沿用建立失敗時的狀態碼。
  return Response.json({ status: true });
});

// 信箱主人用註冊信設定密碼後，才採用那封信對應的名稱。
async function applySignUpName(ctx) {
  const { returned, internalAdapter } = ctx.context;
  if (returned instanceof Error) return;
  const saved = await internalAdapter.consumeVerificationValue(`sign-up-name:${ctx.body.token || ctx.query?.token}`);
  if (!saved) return;
  const [id] = saved.value.split(":", 1);
  await internalAdapter.updateUser(id, { name: saved.value.slice(id.length + 1) });
}

async function createAuth() {
  const { MONGODB_URI, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, VERCEL } = process.env;
  if (!MONGODB_URI) throw new Error("缺少環境變數 MONGODB_URI");
  // 沒有設定 BETTER_AUTH_SECRET 時，由資料庫密碼推導，見 lib/auth-secret.js。
  const secret = authSecret();

  const client = await connectClient();

  const auth = betterAuth({
    ...siteUrls(),
    secret,
    database: mongodbAdapter(client.db(databaseOptions(MONGODB_URI).dbName), { client }),
    rateLimit: {
      enabled: process.env.NODE_ENV === "production",
      storage: "database",
      customRules: {
        "/sign-up/email": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
      },
    },
    advanced: {
      // Vercel 會覆寫這個標頭，訪客無法偽造。自行架站時，請讓反向代理覆寫 x-forwarded-for，
      // 不要轉送訪客傳來的值，否則登入次數限制可以被繞過。
      ipAddress: { ipAddressHeaders: VERCEL ? ["x-vercel-forwarded-for"] : ["x-forwarded-for"] },
    },
    onAPIError: { errorURL: "/sign-in" },
    // 範本沒有修改密碼的畫面，所以關閉這個 API。要提供時再移除這一行，並要求登出其他裝置（revokeOtherSessions），
    // 同時刪除該使用者還沒用過的重設連結。
    // 信箱驗證改由註冊信裡的設定密碼連結完成，也沒有更換信箱的功能，所以一併關閉用不到的驗證與換信箱 API。
    disabledPaths: ["/change-password", "/verify-email", "/send-verification-email", "/change-email"],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: LINK_MINUTES * 60,
      // 只有已註冊的信箱才會寄信，所以放到回應之後，減少回應時間的差異。
      sendResetPassword: async ({ user, url, token }) => {
        after(() =>
          sendEmail({
            to: user.email,
            subject: "重設密碼",
            text: [
              "點以下連結重設密碼：",
              passwordLink(new URL(url).origin, token),
              `連結 ${LINK_MINUTES} 分鐘內有效。不是你本人申請的話，請忽略這封信。`,
            ].join("\n\n"),
          }).catch((error) => console.error("重設密碼信寄送失敗", error)),
        );
      },
      // 能打開信中連結，就證明信箱是本人的；同時讓其他還沒用過的連結失效。
      onPasswordReset: async ({ user }) => {
        const { internalAdapter, adapter } = await auth.$context;
        await adapter.deleteMany({
          model: "verification",
          where: [
            { field: "value", value: user.id },
            { field: "identifier", operator: "starts_with", value: "reset-password:" },
          ],
        });
        if (!user.emailVerified) {
          // 啟用前就連結的 Google 等登入方式，沒有證明屬於信箱主人，一併移除。
          await adapter.deleteMany({
            model: "account",
            where: [
              { field: "userId", value: user.id },
              { field: "providerId", operator: "ne", value: "credential" },
            ],
          });
          await internalAdapter.updateUser(user.id, { emailVerified: true });
          return;
        }
        // 帳號早已啟用（例如用過 Google 登入），就不再採用註冊信裡的名稱。
        await adapter.deleteMany({
          model: "verification",
          where: [
            { field: "value", operator: "starts_with", value: `${user.id}:` },
            { field: "identifier", operator: "starts_with", value: "sign-up-name:" },
          ],
        });
      },
    },
    account: {
      // 依上面的註冊流程，未驗證的帳號沒有人知道密碼，因此信箱主人用 Google 登入時可以安全接手。
      // 如果資料庫裡有用其他方式建立的未驗證帳號，請先刪除那些帳號。
      accountLinking: { requireLocalEmailVerified: false },
    },
    socialProviders:
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        ? // 範本只用轉址方式登入，所以關閉直接送出 Google 憑證（id token）的登入入口。
          { google: { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, disableIdTokenSignIn: true } }
        : {},
    databaseHooks: { user: { create: { before: createProfile }, update: { before: limitProfile } } },
    hooks: { before: beforeAuth, after: afterAuth },
    plugins: [nextCookies()],
  });

  await auth.$context;
  return auth;
}

let authPromise;

// 第一次使用才建立：還沒設定環境變數時仍可建置；連線失敗時不留下壞掉的結果，下次會重試。
export function getAuth() {
  authPromise ??= createAuth().catch((error) => {
    authPromise = undefined;
    throw error;
  });
  return authPromise;
}

export const isGoogleEnabled = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
