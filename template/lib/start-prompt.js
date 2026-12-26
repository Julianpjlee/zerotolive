// 起始畫面（app/page.js）給 AI 的指示。只用得到公開的資訊：網站網址與 Repo 名稱。
const REPO_NAME = /^[\w.-]{1,100}$/;
export const IDEA_MAX = 500;

/** Vercel 提供的 Repo 名稱。格式不對就當作沒有，避免把奇怪的內容放進指示。 */
export function repoName(value = process.env.VERCEL_GIT_REPO_SLUG) {
  return typeof value === "string" && REPO_NAME.test(value) ? value : "";
}

export function startPrompt({ idea = "", origin = "", repo = "", membersOpen = false } = {}) {
  const wish = idea.replace(/\s+/g, " ").trim().slice(0, IDEA_MAX);
  const code = repoName(repo)
    ? `在我的 GitHub 帳號裡，Repo 名稱是「${repoName(repo)}」。`
    : "在我的 GitHub 帳號裡，是部署時 Vercel 自動建立的 Repo。找不到的話，請我到 Vercel 專案頁按「Repository」，把網址貼給你。";

  return [
    "我用 ZeroToLive 的「一鍵部署」建好了一個網站，請幫我接著做。",
    "",
    wish ? `我想做的：${wish}` : "我還沒想好要做什麼。請先問我幾個簡單的問題，幫我決定。",
    "",
    `網站網址：${origin}`,
    `程式碼：${code}`,
    "你那邊如果還沒有這份程式碼，請先帶我把它接上。需要我的 GitHub 帳號名稱，或要我授權 GitHub 時，告訴我要按哪裡。",
    "如果你不能直接改程式碼（例如只是聊天視窗），請先告訴我，並教我改用可以改程式碼的工具。",
    "",
    "請這樣做：",
    "1. 先讀 Repo 裡的 AGENTS.md，照裡面的規則做。",
    "2. 我不懂技術。請用簡單的話跟我說，一次只問一個主題。小事你先決定，做完再告訴我你決定了什麼。",
    "3. 要放上網站的資料（電話、地址、價格、評價等）我沒給的先問我，不要自己編。",
    "4. 先把首頁（app/page.js）換成我的網站，再一步一步加功能。",
    "5. 推到 main 之前，先跟我說你改了什麼，我同意再推。推上去後 Vercel 會自動更新網站。",
    membersOpen
      ? "6. 會員註冊已經開好了，不用再設定。"
      : "6. 會員註冊還沒開。網站用不到會員時，照 AGENTS.md 把登入頁收起來，做完跟我說一聲；之後需要時再帶我開啟。",
  ].join("\n");
}
