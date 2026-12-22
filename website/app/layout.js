import { Geist, Geist_Mono } from "next/font/google";
import { SITE } from "@/lib/stack-config";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata = {
  title: `${SITE.name}｜${SITE.tagline}`,
  description: "勾選網站需要的功能，取得免費技術棧的安裝指令、環境變數、部署清單與給 AI 的完整指示。",
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-Hant" className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
