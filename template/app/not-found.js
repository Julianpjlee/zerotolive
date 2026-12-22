import Link from "next/link";

export const metadata = { title: "找不到頁面" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">找不到這個頁面</h1>
      <Link href="/" className="text-sm underline underline-offset-4">
        回首頁
      </Link>
    </main>
  );
}
