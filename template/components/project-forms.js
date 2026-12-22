"use client";

import { useActionState } from "react";
import { unstable_rethrow } from "next/navigation";
import { createProject, deleteProject } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// 斷線時在原處顯示訊息，不要讓整頁變成錯誤頁。
async function send(action, fallback = {}) {
  try {
    return await action();
  } catch (error) {
    // 導向登入頁也是用例外實作，要交還給 Next.js 處理。
    unstable_rethrow(error);
    return { ...fallback, error: "無法連線，請稍後再試" };
  }
}

const submitProject = (previous, formData) =>
  send(() => createProject(previous, formData), { name: formData.get("name") });
const submitDelete = (_previous, formData) => send(() => deleteProject(formData));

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
  const [state, action, pending] = useActionState(submitDelete, {});

  function confirmDelete(event) {
    if (!window.confirm(`確定要刪除「${name}」嗎？刪除後無法復原。`)) event.preventDefault();
  }

  return (
    <form action={action} onSubmit={confirmDelete} className="flex shrink-0 items-center gap-2">
      <input type="hidden" name="id" value={id} />
      {state?.error && (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      )}
      <Button type="submit" variant="ghost" size="sm" disabled={pending} aria-label={`刪除 ${name}`}>
        刪除
      </Button>
    </form>
  );
}
