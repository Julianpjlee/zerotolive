"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { guard } from "@/lib/db/guard";
import { Project } from "@/lib/db/models/project";

export async function createProject(_previous, formData) {
  const session = await requireSession();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 80) return { error: "名稱請填 1 到 80 個字", name };
  await guard(Project, session).create({ name });
  revalidatePath("/dashboard");
  return {};
}

export async function deleteProject(formData) {
  const session = await requireSession();
  await guard(Project, session).remove(String(formData.get("id") ?? ""));
  revalidatePath("/dashboard");
}
