import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SignOutButton } from "@/components/sign-out-button";
import { guard } from "@/lib/db/guard";
import { Project } from "@/lib/db/models/project";
import { requireSession } from "@/lib/session";
import { createProject, deleteProject } from "./actions";

export const metadata = { title: "儀表板" };

export default async function DashboardPage() {
  const session = await requireSession();
  const projects = await guard(Project, session).list();

  return (
    <main className="mx-auto grid max-w-2xl gap-8 px-6 py-12">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">我的專案</h1>
          <p className="truncate text-sm text-muted-foreground">{session.user.email}</p>
        </div>
        <SignOutButton />
      </header>

      <form action={createProject} className="flex gap-2">
        <Input name="name" aria-label="專案名稱" placeholder="專案名稱" maxLength={80} required />
        <Button type="submit">新增</Button>
      </form>

      {projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">還沒有專案，先新增一個吧。</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {projects.map((project) => (
            <li key={String(project._id)} className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="min-w-0 break-words">{project.name}</span>
              <form action={deleteProject}>
                <input type="hidden" name="id" value={String(project._id)} />
                <Button type="submit" variant="ghost" size="sm" aria-label={`刪除 ${project.name}`}>
                  刪除
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
