import Link from "next/link";
import { CreateProjectForm, DeleteProjectButton } from "@/components/project-forms";
import { SignOutButton } from "@/components/sign-out-button";
import { guard } from "@/lib/db/guard";
import { Project } from "@/lib/db/models/project";
import { requireSession } from "@/lib/session";

export const metadata = { title: "儀表板" };

export default async function DashboardPage({ searchParams }) {
  const session = await requireSession();
  const page = Math.max(Math.trunc(Number((await searchParams).page)) || 1, 1);
  const { items: projects, hasMore } = await guard(Project, session).listPage({ page });

  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-8 px-6 py-12">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">我的專案</h1>
          <p className="truncate text-sm text-muted-foreground">{session.user.email}</p>
        </div>
        <SignOutButton />
      </header>

      <CreateProjectForm />

      {projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {page === 1 ? "還沒有專案，先新增一個吧。" : "這一頁沒有資料。"}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {projects.map((project) => (
            <li key={String(project._id)} className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="min-w-0 [overflow-wrap:anywhere]">{project.name}</span>
              <DeleteProjectButton id={String(project._id)} name={project.name} />
            </li>
          ))}
        </ul>
      )}

      {(page > 1 || hasMore) && (
        <nav aria-label="分頁" className="flex justify-between text-sm underline-offset-4">
          {page > 1 ? (
            <Link className="hover:underline" href={`/dashboard?page=${page - 1}`}>
              上一頁
            </Link>
          ) : (
            <span />
          )}
          {hasMore && (
            <Link className="hover:underline" href={`/dashboard?page=${page + 1}`}>
              下一頁
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
