import { Geist, Geist_Mono } from "next/font/google";
import { SITE } from "@/lib/stack-config";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata = {
  title: `${SITE.name}｜${SITE.tagline}`,
  description: "按一下「一鍵部署」，免費把網站架起來。會員登入、資料庫都先準備好，上線後再跟 AI 說你想做什麼。",
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-Hant" className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
