"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { categorySchema } from "@/lib/schemas/category";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { category } from "@/server/db/schema";
import { seedCategories } from "@/server/services/seed";

export async function saveCategory(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  if (id && parsed.data.parentId === id) return { ok: false as const };
  const db = getDb();
  try {
    if (id) {
      await db
        .update(category)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(and(eq(category.id, id), eq(category.userId, session.user.id)));
    } else {
      await db
        .insert(category)
        .values({ ...parsed.data, userId: session.user.id });
    }
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function deleteCategory(id: string) {
  const session = await requireSession();
  try {
    await getDb()
      .delete(category)
      .where(and(eq(category.id, id), eq(category.userId, session.user.id)));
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
