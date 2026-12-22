"use client";

import { useActionState } from "react";
import { unstable_rethrow } from "next/navigation";
import { createProject, deleteProject } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

async function submitProject(previous, formData) {
  try {
    return await createProject(previous, formData);
  } catch (error) {
    // 導向登入頁也是用例外實作，要交還給 Next.js 處理。
    unstable_rethrow(error);
    return { error: "無法連線，請稍後再試", name: formData.get("name") };
  }
}

export function CreateProjectForm() {
  const [state, action, pending] = useActionState(submitProject, {});

  return (
    <form action={action} className="grid gap-2">
      <div className="flex gap-2">
        <Input name="name" aria-label="專案名稱" placeholder="專案名稱" defaultValue={state.name} required />
        <Button type="submit" disabled={pending}>
          新增
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function DeleteProjectButton({ id, name }) {
  function confirmDelete(event) {
    if (!window.confirm(`確定要刪除「${name}」嗎？刪除後無法復原。`)) event.preventDefault();
  }

  return (
    <form action={deleteProject} onSubmit={confirmDelete}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm" aria-label={`刪除 ${name}`}>
        刪除
      </Button>
    </form>
  );
}
