"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import { debtPaymentSchema, debtSchema } from "@/lib/schemas/debt";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { debt, debtPayment } from "@/server/db/schema";
import { rebuildSnapshots } from "@/server/services/networth";

const num = (v: string) => v.replace(",", ".");

// Dates and amounts move past net worth too, so the history is recomputed.
async function refresh(userId: string) {
  await rebuildSnapshots(userId, businessToday());
  revalidatePath("/", "layout");
}

const owned = async (userId: string, id: string) => {
  const [d] = await getDb()
    .select({ id: debt.id })
    .from(debt)
    .where(and(eq(debt.id, id), eq(debt.userId, userId)));
  return !!d;
};

export async function saveDebt(id: string | null, input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = debtSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = { ...parsed.data, amount: num(parsed.data.amount) };
  const db = getDb();
  if (id) {
    if (!(await owned(userId, id))) return { ok: false as const };
    await db
      .update(debt)
      .set({ ...v, updatedAt: new Date() })
      .where(eq(debt.id, id));
  } else {
    await db.insert(debt).values({ ...v, userId });
  }
  await refresh(userId);
  return { ok: true as const };
}

export async function deleteDebt(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  if (!(await owned(userId, id))) return { ok: false as const };
  await getDb().delete(debt).where(eq(debt.id, id));
  await refresh(userId);
  return { ok: true as const };
}

export async function addDebtPayment(input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = debtPaymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  if (!(await owned(userId, parsed.data.debtId))) return { ok: false as const };
  await getDb()
    .insert(debtPayment)
    .values({ ...parsed.data, amount: num(parsed.data.amount) });
  await refresh(userId);
  return { ok: true as const };
}

export async function deleteDebtPayment(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  const db = getDb();
  const [p] = await db
    .select({ debtId: debtPayment.debtId })
    .from(debtPayment)
    .where(eq(debtPayment.id, id));
  if (!p || !(await owned(userId, p.debtId))) return { ok: false as const };
  await db.delete(debtPayment).where(eq(debtPayment.id, id));
  await refresh(userId);
  return { ok: true as const };
}
