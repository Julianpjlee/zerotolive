"use client";

import { useActionState } from "react";
import { createProject, deleteProject } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateProjectForm() {
  const [state, action, pending] = useActionState(createProject, {});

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
