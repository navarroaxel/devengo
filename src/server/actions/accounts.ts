"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { accountSchema } from "@/lib/schemas/account";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { financeAccount } from "@/server/db/schema";

export async function saveAccount(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const values = {
    ...parsed.data,
    institution: parsed.data.institution || null,
  };
  const db = getDb();
  try {
    if (id) {
      await db
        .update(financeAccount)
        .set({ ...values, updatedAt: new Date() })
        .where(
          and(
            eq(financeAccount.id, id),
            eq(financeAccount.userId, session.user.id),
          ),
        );
    } else {
      await db
        .insert(financeAccount)
        .values({ ...values, userId: session.user.id });
    }
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Accounts are deactivated rather than deleted once transactions exist (Phase 3). */
export async function deleteAccount(id: string) {
  const session = await requireSession();
  try {
    await getDb()
      .delete(financeAccount)
      .where(
        and(
          eq(financeAccount.id, id),
          eq(financeAccount.userId, session.user.id),
        ),
      );
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}
