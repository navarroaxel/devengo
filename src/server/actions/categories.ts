"use server";

import { revalidatePath } from "next/cache";
import { categorySchema } from "@/lib/schemas/category";
import { requireSession } from "@/server/auth";
import {
  deleteCategoryRow,
  saveCategoryRow,
} from "@/server/services/categories";
import { seedCategories } from "@/server/services/seed";

export async function saveCategory(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  if (id && parsed.data.parentId === id) return { ok: false as const };
  try {
    await saveCategoryRow(session.user.id, id, parsed.data);
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function deleteCategory(id: string) {
  const session = await requireSession();
  try {
    await deleteCategoryRow(session.user.id, id);
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function loadDefaultCategories() {
  const session = await requireSession();
  await seedCategories(session.user.id);
  revalidatePath("/", "layout");
}
