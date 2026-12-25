"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/session";
import { guard } from "@/lib/db/guard";
import { Project } from "@/lib/db/models/project";

// 每個人可以建立的筆數上限，避免有人不斷新增把資料庫塞滿。
const MAX_PROJECTS = 200;

export async function createProject(_previous, formData) {
  const session = await requireSession();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 80) return { error: "名稱請填 1 到 80 個字", name };
  const projects = guard(Project, session);
  const { _id } = await projects.create({ name });
  // 先新增再檢查，同時送出很多次也擋得住。
  if ((await projects.count()) > MAX_PROJECTS) {
    await projects.remove(_id);
    return { error: `最多只能建立 ${MAX_PROJECTS} 個專案，請先刪除不需要的`, name };
  }
  revalidatePath("/dashboard");
  return {};
}

export async function deleteProject(formData) {
  const session = await requireSession();
  await guard(Project, session).remove(String(formData.get("id") ?? ""));
  revalidatePath("/dashboard");
}
