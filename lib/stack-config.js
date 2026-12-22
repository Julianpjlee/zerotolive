/**
 * 唯一的設定來源：工具清單、套件白名單、環境變數、部署步驟與所有範本文字。
 * 新增或移除工具只需要改這個檔案；組合邏輯在 lib/generate.js。
 */

export const SITE = {
  name: "ZeroToLive",
  tagline: "勾選需求，交給 AI 把網站架起來",
  // 上線後填入，例如 "https://zerotolive.example.com"（結尾不加斜線）
  url: "",
  // 本專案公開後的 GitHub 網址，例如 "https://github.com/你的帳號/zerotolive"
  // 留空時，兩個官方按鈕會顯示「即將推出」，安裝指令改為從零建立。
  repoUrl: "",
  // 範本所在的子資料夾；使用者與 AI 只會複製這個資料夾
  templateDir: "template",
  // 免費額度與套件版本的最後查證日期
  verifiedAt: "2026-12-22",
};

export const FREE_OPEN_SOURCE = "免費開源";
export const FREE_TIER = "免費額度";

/**
 * 欄位說明
 * - locked：固定選取，不能取消
 * - group：同組只能選一個；requires：依賴的工具；replaces：勾選時會取代的工具
 * - packages / devPackages：npm 白名單，一律鎖定主版本
 * - commands：npm install 之前執行的固定指令
 * - env：[變數名稱, 說明]
 * - rules：寫進 AGENTS.md；deploy：寫進 DEPLOY.md
 */
export const TOOLS = [
  // ── Must-Have ─────────────────────────────────────────────
  {
    id: "nextjs",
    tier: "must",
    category: "框架",
    name: "Next.js（App Router）+ React",
    badge: FREE_OPEN_SOURCE,
    purpose: "前端與後端寫在同一個專案，使用 JavaScript",
    locked: true,
    url: "https://nextjs.org/docs",
    rules: ["使用 App Router 與 JavaScript，不使用 TypeScript。", "保留 `next.config` 既有的 Tailwind 設定。"],
  },
  {
    id: "tailwind",
    tier: "must",
    category: "樣式",
    name: "Tailwind CSS",
    badge: FREE_OPEN_SOURCE,
    purpose: "直接在元件上寫樣式，不用另外管理 CSS 檔",
    locked: true,
    url: "https://tailwindcss.com/docs",
  },
  {
    id: "shadcn",
    tier: "must",
    category: "UI 元件庫",
    group: "ui",
    name: "shadcn/ui + Lucide",
    badge: FREE_OPEN_SOURCE,
    purpose: "以 Radix UI 為底，元件原始碼直接放進專案",
    url: "https://ui.shadcn.com/docs",
    commands: ["npx shadcn@4 init --template next --base radix --preset nova --yes"],
    packages: ["lucide-react@1"],
    rules: ["UI 元件優先使用 shadcn/ui，圖示使用 Lucide。"],
  },
  {
    id: "daisyui",
    tier: "must",
    category: "UI 元件庫",
    group: "ui",
    name: "daisyUI",
    badge: FREE_OPEN_SOURCE,
    purpose: "用簡短的 class 名稱快速套出介面",
    url: "https://daisyui.com/docs",
    devPackages: ["daisyui@5"],
    rules: ['UI 使用 daisyUI 的 class，並在 `app/globals.css` 加上 `@plugin "daisyui";`。'],
  },
  {
    id: "mongodb",
    tier: "must",
    category: "資料庫",
    name: "MongoDB Atlas + Mongoose",
    badge: FREE_TIER,
    purpose: "存放網站資料，並內建統一權限檢查層",
    quota: "M0 免費 512 MB",
    url: "https://www.mongodb.com/docs/atlas/",
    packages: ["mongoose@9"],
    env: [["MONGODB_URI", "MongoDB Atlas 連線字串，網址中要包含資料庫名稱"]],
    deploy: {
      title: "建立 MongoDB Atlas 免費資料庫",
      link: "https://www.mongodb.com/cloud/atlas/register",
      steps: [
        "註冊後為這個網站建立一個獨立的 Project，再建立 M0 免費叢集。每個 Project 只能有 1 個 M0。",
        "在 Database Access 建立專用帳號，只給這個資料庫的讀寫權限。",
        "Vercel 的連線 IP 不固定，需在 Network Access 允許 `0.0.0.0/0`，因此密碼務必使用長隨機字串。",
        "複製連線字串作為 `MONGODB_URI`。",
        "注意：M0 連續 30 天沒有連線會自動暫停。",
      ],
    },
  },
  {
    id: "better-auth",
    tier: "must",
    category: "會員登入",
    group: "auth",
    requires: ["mongodb"],
    name: "Better Auth",
    badge: FREE_OPEN_SOURCE,
    purpose: "信箱驗證與 Google 登入，新專案建議選這個",
    url: "https://better-auth.com/docs",
    packages: ["better-auth@1", "@better-auth/mongo-adapter@1", "mongodb@7"],
    env: [
      ["BETTER_AUTH_SECRET", "至少 32 字元的隨機字串，可用 openssl rand -base64 32 產生"],
      ["BETTER_AUTH_URL", "正式網址，例如 https://example.com；本機填 http://localhost:3000"],
      ["GOOGLE_CLIENT_ID", "選填：Google 登入"],
      ["GOOGLE_CLIENT_SECRET", "選填：Google 登入"],
    ],
    rules: [
      "Better Auth 的 MongoDB 轉接器使用原生驅動。登入相關資料只能由 Better Auth 存取，其他程式不得直接讀寫。",
      "正式環境的登入限流使用資料庫儲存（`rateLimit.storage: \"database\"`），不要用記憶體。",
    ],
    deploy: {
      title: "設定 Google 登入（選用）",
      link: "https://console.cloud.google.com/apis/credentials",
      steps: [
        "建立 OAuth 2.0 用戶端，類型選「網頁應用程式」。",
        "授權的重新導向 URI 填入 `https://你的網域/api/auth/callback/google`，本機測試再加一筆 `http://localhost:3000/api/auth/callback/google`。",
        "把用戶端編號與密鑰填到 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`。",
      ],
    },
  },
  {
    id: "nextauth",
    tier: "must",
    category: "會員登入",
    group: "auth",
    requires: ["mongodb"],
    name: "NextAuth.js",
    badge: FREE_OPEN_SOURCE,
    purpose: "適合已在使用的專案；官方建議新專案改用 Better Auth",
    url: "https://next-auth.js.org",
    packages: ["next-auth@4"],
    env: [
      ["NEXTAUTH_SECRET", "至少 32 字元的隨機字串，可用 openssl rand -base64 32 產生"],
      ["NEXTAUTH_URL", "正式網址，例如 https://example.com；本機填 http://localhost:3000"],
      ["GOOGLE_CLIENT_ID", "Google 登入"],
      ["GOOGLE_CLIENT_SECRET", "Google 登入"],
    ],
    rules: [
      "使用 NextAuth.js 第 4 版的寫法，不要混用 Auth.js 第 5 版的 API。",
      "登入狀態使用 JWT，不安裝資料庫轉接器：`@auth/mongodb-adapter` 依賴的 MongoDB 驅動有未修補的重大漏洞。",
      "在 `session` callback 把 `token.sub` 填入 `session.user.id`，供權限層使用。",
    ],
    deploy: {
      title: "設定 Google 登入",
      link: "https://console.cloud.google.com/apis/credentials",
      steps: [
        "建立 OAuth 2.0 用戶端，類型選「網頁應用程式」。",
        "授權的重新導向 URI 填入 `https://你的網域/api/auth/callback/google`，本機測試再加一筆 `http://localhost:3000/api/auth/callback/google`。",
        "把用戶端編號與密鑰填到 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`。",
      ],
    },
  },
  {
    id: "resend",
    tier: "must",
    category: "交易信",
    group: "email",
    name: "Resend",
    badge: FREE_TIER,
    purpose: "寄送驗證信、通知信",
    quota: "每月 3,000 封，每天最多 100 封",
    url: "https://resend.com/docs",
    packages: ["resend@6"],
    env: [
      ["RESEND_API_KEY", "Resend API 金鑰"],
      ["EMAIL_FROM", "已驗證網域的寄件人，例如 我的網站 <hello@example.com>"],
    ],
    rules: ["所有信件透過 `lib/email.js` 的單一函式寄出，並檢查回傳的 `error`。"],
    deploy: {
      title: "設定 Resend 寄信",
      link: "https://resend.com/signup",
      steps: [
        "在 Domains 新增你的網域，依畫面設定 DNS 紀錄並等待驗證完成。",
        "建立只有寄信權限的 API Key，填到 `RESEND_API_KEY`。",
        "`EMAIL_FROM` 必須使用已驗證的網域，否則只能寄給自己。",
      ],
    },
  },
  {
    id: "vercel",
    tier: "must",
    category: "版控與部署",
    name: "GitHub + Vercel",
    badge: FREE_TIER,
    purpose: "推送程式碼後自動部署",
    quota: "Hobby 個人非商業免費，商業用需 Pro",
    locked: true,
    url: "https://vercel.com/docs",
  },

  // ── Nice-to-Have ──────────────────────────────────────────
  {
    id: "stripe",
    tier: "nice",
    category: "金流收款",
    name: "Stripe",
    badge: "無月費",
    purpose: "收單次付款或訂閱費用",
    quota: "無月費，成交才抽成",
    url: "https://docs.stripe.com",
    packages: ["stripe@23"],
    env: [
      ["STRIPE_SECRET_KEY", "Stripe 密鑰；測試時使用 sk_test_ 開頭"],
      ["STRIPE_WEBHOOK_SECRET", "Webhook 簽章密鑰"],
      ["STRIPE_PRICE_ID", "商品價格 ID"],
    ],
    rules: [
      "付款使用 Stripe Checkout，不自行處理信用卡資料。",
      "付款結果只以驗證過簽章的 Webhook 為準，不相信前端回傳；同一事件重複送達時不得重複處理。",
    ],
    deploy: {
      title: "設定 Stripe 收款",
      link: "https://dashboard.stripe.com/register",
      steps: [
        "先到 https://stripe.com/global 確認你的公司所在地可以開立 Stripe 帳號。",
        "先用測試模式建立商品與價格，把價格 ID 填到 `STRIPE_PRICE_ID`。",
        "新增 Webhook，網址為 `https://你的網域/api/webhooks/stripe`，再把簽章密鑰填到 `STRIPE_WEBHOOK_SECRET`。",
        "測試付款成功後，再完成身分驗證並換成正式金鑰。",
        "收費網站屬於商業用途，Vercel 需使用 Pro 方案。",
      ],
    },
  },
  {
    id: "vercel-blob",
    tier: "nice",
    category: "圖片與檔案儲存",
    name: "Vercel Blob",
    badge: FREE_TIER,
    purpose: "讓使用者上傳圖片或檔案",
    quota: "每月 1 GB",
    url: "https://vercel.com/docs/vercel-blob",
    packages: ["@vercel/blob@3"],
    env: [["BLOB_READ_WRITE_TOKEN", "在 Vercel 建立 Blob 儲存空間後取得"]],
    rules: ["上傳前必須確認登入狀態，並限制檔案類型與大小。私人檔案不得使用公開網址。"],
    deploy: {
      title: "建立 Vercel Blob",
      link: "https://vercel.com/docs/vercel-blob",
      steps: [
        "在 Vercel 專案的 Storage 分頁建立 Blob，並連結到這個專案。",
        "Hobby 方案超過額度會停用 30 天，不會自動扣款。",
      ],
    },
  },
  {
    id: "cloudfront",
    tier: "nice",
    category: "圖片與檔案儲存",
    name: "AWS CloudFront",
    badge: FREE_TIER,
    purpose: "把大量圖片快速送到世界各地",
    quota: "免費方案每月 0 美元，含 100 GB 流量",
    url: "https://docs.aws.amazon.com/cloudfront/",
    packages: ["@aws-sdk/client-s3@3", "@aws-sdk/s3-request-presigner@3"],
    env: [
      ["S3_REGION", "S3 所在區域，例如 ap-northeast-1"],
      ["S3_BUCKET", "S3 儲存桶名稱"],
      ["S3_ACCESS_KEY_ID", "只有該儲存桶權限的 IAM 金鑰"],
      ["S3_SECRET_ACCESS_KEY", "IAM 密鑰"],
      ["NEXT_PUBLIC_CDN_URL", "CloudFront 網址"],
    ],
    rules: ["S3 儲存桶保持私有，只透過 CloudFront 對外；上傳使用短效的預簽網址，並限制類型與大小。"],
    deploy: {
      title: "設定 S3 與 CloudFront",
      link: "https://aws.amazon.com/cloudfront/pricing/",
      steps: [
        "建立私有的 S3 儲存桶，再建立 CloudFront 並選擇 Free 方案。",
        "建立只能存取該儲存桶的 IAM 使用者，不要使用 root 金鑰。",
        "AWS 免費方案帳號（Free Tier）不能使用 CloudFront 的固定費率方案，需先升級為一般帳號。",
        "在 AWS Budgets 設定費用警示，避免其他 AWS 服務產生費用。",
      ],
    },
  },
  {
    id: "mux",
    tier: "nice",
    category: "影片串流與字幕",
    name: "Mux",
    badge: FREE_TIER,
    purpose: "上傳影片後自動轉檔、播放並產生字幕",
    quota: "10 支影片，每月 10 萬分鐘播放",
    url: "https://www.mux.com/docs",
    packages: ["@mux/ts@16", "@mux/mux-player-react@3"],
    env: [
      ["MUX_TOKEN_ID", "Mux API Token ID"],
      ["MUX_TOKEN_SECRET", "Mux API Token 密鑰"],
      ["MUX_WEBHOOK_SECRET", "Mux Webhook 簽章密鑰"],
    ],
    rules: ["付費影片使用 signed playback，並在伺服器確認購買紀錄後才簽發播放權限。"],
    deploy: {
      title: "設定 Mux 影片",
      link: "https://dashboard.mux.com/signup",
      steps: [
        "建立 API Access Token，只勾選 Mux Video 權限。",
        "新增 Webhook，網址為 `https://你的網域/api/webhooks/mux`。",
        "免費方案最多存放 10 支影片，且不含直播。",
      ],
    },
  },
  {
    id: "upstash-redis",
    tier: "nice",
    category: "限流與背景排程",
    name: "Upstash Redis",
    badge: FREE_TIER,
    purpose: "限制同一人短時間內重複請求，也可當快取",
    quota: "每月 50 萬次指令",
    url: "https://upstash.com/docs/redis",
    packages: ["@upstash/redis@1", "@upstash/ratelimit@2"],
    env: [
      ["UPSTASH_REDIS_REST_URL", "Upstash Redis REST 網址"],
      ["UPSTASH_REDIS_REST_TOKEN", "Upstash Redis REST Token"],
    ],
    rules: ["公開的表單與 API 都要限流，已登入者以使用者 id 計算，未登入者以 IP 計算。"],
    deploy: {
      title: "建立 Upstash Redis",
      link: "https://console.upstash.com",
      steps: ["建立免費資料庫，區域選擇靠近 Vercel 部署區域的位置。", "從 REST API 區塊複製網址與 Token。"],
    },
  },
  {
    id: "upstash-qstash",
    tier: "nice",
    category: "限流與背景排程",
    name: "Upstash QStash",
    badge: FREE_TIER,
    purpose: "定時執行工作，或把耗時工作放到背景",
    quota: "每天 1,000 則訊息",
    url: "https://upstash.com/docs/qstash",
    packages: ["@upstash/qstash@2"],
    env: [
      ["QSTASH_TOKEN", "QStash Token"],
      ["QSTASH_CURRENT_SIGNING_KEY", "目前的簽章密鑰"],
      ["QSTASH_NEXT_SIGNING_KEY", "下一組簽章密鑰"],
    ],
    rules: ["接收 QStash 的路由必須驗證簽章，並能承受同一則訊息重複送達。"],
    deploy: {
      title: "設定 Upstash QStash",
      link: "https://console.upstash.com/qstash",
      steps: ["從 QStash 頁面複製 Token 與兩組簽章密鑰。"],
    },
  },
  {
    id: "google-analytics",
    tier: "nice",
    category: "流量與行為分析",
    name: "Google Analytics",
    badge: "免費",
    purpose: "看有多少人來、從哪裡來",
    quota: "免費",
    url: "https://developers.google.com/analytics",
    packages: ["@next/third-parties@16"],
    env: [["NEXT_PUBLIC_GA_ID", "評估 ID，以 G- 開頭"]],
    rules: ["分析工具只在正式環境載入，並依當地法規取得訪客同意。"],
    deploy: {
      title: "建立 Google Analytics",
      link: "https://analytics.google.com",
      steps: ["建立資源與網站資料串流，複製評估 ID。"],
    },
  },
  {
    id: "clarity",
    tier: "nice",
    category: "流量與行為分析",
    name: "Microsoft Clarity",
    badge: "免費",
    purpose: "用熱圖和錄影看訪客怎麼操作",
    quota: "免費",
    url: "https://learn.microsoft.com/clarity/",
    packages: ["@microsoft/clarity@1"],
    env: [["NEXT_PUBLIC_CLARITY_PROJECT_ID", "Clarity 專案 ID"]],
    rules: ["含個人資料的畫面要設定遮罩，避免被 Clarity 錄下。"],
    deploy: {
      title: "建立 Microsoft Clarity",
      link: "https://clarity.microsoft.com",
      steps: ["新增專案並複製專案 ID。"],
    },
  },
  {
    id: "posthog",
    tier: "nice",
    category: "流量與行為分析",
    name: "PostHog",
    badge: FREE_TIER,
    purpose: "追蹤使用者做了哪些動作、在哪一步離開",
    quota: "每月前 100 萬筆事件",
    url: "https://posthog.com/docs",
    packages: ["posthog-js@1"],
    env: [
      ["NEXT_PUBLIC_POSTHOG_KEY", "PostHog 專案金鑰（可公開）"],
      ["NEXT_PUBLIC_POSTHOG_HOST", "例如 https://us.i.posthog.com 或 https://eu.i.posthog.com"],
    ],
    rules: ["事件內容不得包含密碼、密鑰或付款資料。"],
    deploy: {
      title: "建立 PostHog",
      link: "https://us.posthog.com/signup",
      steps: ["建立專案並複製專案金鑰與主機網址。", "在帳單頁設定用量上限，避免超出免費額度。"],
    },
  },
  {
    id: "crisp",
    tier: "nice",
    category: "客服聊天視窗",
    name: "Crisp",
    badge: "免費方案",
    purpose: "在網站右下角放即時客服",
    quota: "免費方案含 2 個客服席位",
    url: "https://docs.crisp.chat",
    packages: ["crisp-sdk-web@1"],
    env: [["NEXT_PUBLIC_CRISP_WEBSITE_ID", "Crisp 網站 ID"]],
    rules: ["Crisp 只在使用者端元件載入，不要把密鑰或內部資料傳給它。"],
    deploy: {
      title: "建立 Crisp 客服",
      link: "https://app.crisp.chat",
      steps: ["新增網站，從設定頁複製 Website ID。"],
    },
  },
  {
    id: "mailgun",
    tier: "nice",
    category: "舊版替代寄信",
    group: "email",
    name: "Mailgun",
    badge: FREE_TIER,
    purpose: "已有 Mailgun 帳號時使用，會取代 Resend",
    quota: "每天 100 封",
    url: "https://documentation.mailgun.com",
    packages: ["mailgun.js@14"],
    env: [
      ["MAILGUN_API_KEY", "Mailgun API 金鑰"],
      ["MAILGUN_DOMAIN", "已驗證的寄信網域"],
      ["EMAIL_FROM", "已驗證網域的寄件人，例如 我的網站 <hello@example.com>"],
    ],
    rules: ["所有信件透過 `lib/email.js` 的單一函式寄出，並處理寄送失敗。"],
    deploy: {
      title: "設定 Mailgun 寄信",
      link: "https://signup.mailgun.com/new/signup",
      steps: ["新增並驗證寄信網域。", "建立只限該網域使用的寄信金鑰。"],
    },
  },
  {
    id: "electron",
    tier: "nice",
    category: "跨平台打包",
    name: "Electron",
    badge: FREE_OPEN_SOURCE,
    purpose: "把網站包成 Windows、macOS 桌面 App",
    quota: "免費；上架簽章另計",
    url: "https://www.electronjs.org/docs/latest",
    devPackages: ["electron@45"],
    rules: [
      "Electron 視窗載入已部署的正式網址，不把伺服器密鑰打包進 App。",
      "保持 `contextIsolation` 與 `sandbox` 開啟、`nodeIntegration` 關閉，並阻擋前往其他網域。",
    ],
    deploy: {
      title: "打包 Electron 桌面 App",
      link: "https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging",
      steps: ["網站正式上線後再打包。", "對外發佈需要 Windows 程式碼簽章與 Apple 開發者帳號，兩者都要付費。"],
    },
  },
  {
    id: "capacitor",
    tier: "nice",
    category: "跨平台打包",
    name: "Capacitor",
    badge: FREE_OPEN_SOURCE,
    purpose: "把網站包成 iOS、Android 手機 App",
    quota: "免費；上架帳號另計",
    url: "https://capacitorjs.com/docs",
    packages: ["@capacitor/core@9", "@capacitor/ios@9", "@capacitor/android@9"],
    devPackages: ["@capacitor/cli@9"],
    rules: [
      "手機 App 的介面需另外以靜態檔打包，並呼叫已部署網站的 API；不把伺服器密鑰打包進 App。",
    ],
    deploy: {
      title: "打包 Capacitor 手機 App",
      link: "https://capacitorjs.com/docs/getting-started",
      steps: [
        "網站正式上線後再打包；需要 Node.js 24 以上，iOS 另外需要一台 Mac。",
        "上架需要付費的 Apple Developer 與 Google Play 開發者帳號。",
        "只把網頁包一層的 App 可能被 Apple 退件，需要加入手機專屬功能。",
      ],
    },
  },
];

const CORE = ["nextjs", "tailwind", "shadcn", "mongodb", "better-auth", "resend", "vercel"];

export const PRESETS = [
  { id: "mvp", name: "極速 MVP 工具站", description: "只含核心工具，最快上線", tools: CORE },
  {
    id: "saas",
    name: "收費 SaaS",
    description: "加上收款、限流、客服與行為分析",
    tools: [...CORE, "stripe", "upstash-redis", "crisp", "posthog"],
  },
  {
    id: "course",
    name: "影音課程／內容站",
    description: "加上影片、檔案、收款與熱圖",
    tools: [...CORE, "mux", "vercel-blob", "stripe", "clarity"],
  },
];

// 公開範本已內建的組合；選擇符合時，AI 會直接從範本開始。
export const TEMPLATE_TOOLS = CORE;

export const TEMPLATE_ENV = ["MONGODB_URI", "BETTER_AUTH_SECRET", "RESEND_API_KEY", "EMAIL_FROM"];

export const PROJECT_DIR = "my-app";

export const BASE_COMMANDS = {
  fromTemplate: (templateUrl) =>
    `npx create-next-app@16 ${PROJECT_DIR} --example ${templateUrl} --use-npm`,
  fromScratch: `npx create-next-app@16 ${PROJECT_DIR} --js --tailwind --app --no-src-dir --import-alias "@/*" --use-npm --yes`,
  enter: `cd ${PROJECT_DIR}`,
};

export const TEXT = {
  installWarning: "執行前請確認套件名稱與指令內容",

  principles: [
    "不得自行引入清單以外的套件或服務。確實需要時，先說明理由並取得使用者同意。",
    "這個網站使用自己的資料庫與登入，不與其他網站共用帳號、資料庫或密鑰。",
    "不得讀取、輸出、提交或外傳任何 `.env` 檔與密鑰。需要確認時，只檢查變數是否存在。",
    "新增環境變數時，只更新 `.env.example` 的名稱與說明，由使用者自行填值。",
    "只有可以公開的值才能使用 `NEXT_PUBLIC_` 前綴。",
    "所有外部輸入都要在伺服器端驗證；不要使用 `dangerouslySetInnerHTML`。",
  ],

  dataRules: [
    "業務資料的 model 一律用 `lib/db/guard.js` 的 `defineModel()` 建立，放在 `lib/db/models/`。",
    "所有 Mongoose 讀寫一律透過 `guard(Model, session)`。權限層會自動加上擁有者條件，直接呼叫 model 會拋錯。",
    "不得使用 `mongoose.model()`、`Model.collection`、`mongoose.connection.db` 或原生驅動繞過權限層。",
    "需要跨使用者或管理員功能時，在權限層新增具名方法並補測試。",
    "每個 Server Action 與 Route Handler 都要自行確認登入狀態，不能只靠頁面擋。",
  ],

  dataRulesWithoutAuth:
    "目前沒有選擇會員登入，權限層會拒絕所有未登入的讀寫。需要公開讀取時，在權限層新增唯讀的具名方法；不要開放匿名寫入。",

  stopRules: [
    "需要登入或授權第三方服務",
    "需要填寫密鑰（請使用者自行填入 `.env.local` 或 Vercel，不要貼進對話）",
    "可能產生費用，或需要升級方案",
    "刪除資料或覆蓋既有檔案",
    "部署到正式環境。新的 Vercel 專案第一次部署一定是正式環境，即使沒有加 `--prod`",
  ],

  agentIntro: [
    "你是協助使用者建立網站的 AI 開發工具。請依照這份說明，在使用者的電腦上建立專案。",
    "使用者的指示優先於這份說明。只執行「安裝指令」列出的指令與一般的 git、npm、檢查指令，不要執行其他來源的腳本。",
  ],

  agentSteps: {
    prepare:
      "先用三句話內告訴使用者你要做什麼，並確認專案名稱與存放位置。檢查 Node.js 為 22 以上，且目標資料夾不存在。",
    install: "逐行執行「安裝指令」，把 `my-app` 換成使用者的專案名稱。任何一行失敗就停下來說明原因。",
    template: "範本已內建登入、權限層與寄信，不要重寫這些部分。先閱讀專案內的 `AGENTS.md`。",
    guard: "建立 `lib/db/connect.js` 與 `lib/db/guard.js`，內容照抄本文件最後的「權限檢查層」，不要自行改寫。",
    files:
      "把「AGENTS.md」加進專案根目錄的 `AGENTS.md`；檔案已存在時，加在原有內容後面，不要刪除原本的規則。再依「.env.example」更新同名檔案，並確認它不會被 `.gitignore` 排除。",
    integrate: "依選用工具逐一接好功能，每完成一項就確認能正常建置。",
    secrets:
      "請使用者建立 `.env.local` 並自行填入密鑰，也可以先留空，等帳號申請好再補。隨機密鑰可以由你產生並直接寫入檔案，但不要顯示內容。",
    verify: "執行 `npm run build`；有測試時也執行 `npm test`。在本機開啟網站，確認首頁與主要流程可用。",
    deploy: "取得使用者同意後，依「部署清單」建立 GitHub Repo 並部署到 Vercel，最後回報網址與尚未完成的項目。",
  },

  notices: {
    commercial: "收款屬於商業用途，Vercel 需使用 Pro 方案。",
    noEmail: "沒有寄信服務就無法寄驗證信，登入只能使用 Google。",
    nextAuth: "npm audit 會對 NextAuth.js 的相依套件顯示重大警告，新專案請改用 Better Auth。",
    capacitor: "Capacitor 需要 Node.js 24 以上，npm audit 會對它的打包工具顯示高風險警告。",
  },
};
