"use server";

import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import { debtPaymentSchema, debtSchema } from "@/lib/schemas/debt";
import { requireSession } from "@/server/auth";
import {
  addDebtPaymentRow,
  deleteDebtPaymentRow,
  deleteDebtRow,
  saveDebtRow,
} from "@/server/services/debts";
import { rebuildSnapshots } from "@/server/services/networth";

const num = (v: string) => v.replace(",", ".");

// Dates and amounts move past net worth too, so the history is recomputed.
async function refresh(userId: string) {
  await rebuildSnapshots(userId, businessToday());
  revalidatePath("/", "layout");
}

const done = async (userId: string, ok: boolean) => {
  if (!ok) return { ok: false as const };
  await refresh(userId);
  return { ok: true as const };
};

export async function saveDebt(id: string | null, input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = debtSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const values = { ...parsed.data, amount: num(parsed.data.amount) };
  return done(userId, await saveDebtRow(userId, id, values));
}

export async function deleteDebt(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  return done(userId, await deleteDebtRow(userId, id));
}

export async function addDebtPayment(input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = debtPaymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  return done(
    userId,
    await addDebtPaymentRow(userId, {
      ...parsed.data,
      amount: num(parsed.data.amount),
    }),
  );
}

export async function deleteDebtPayment(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  return done(userId, await deleteDebtPaymentRow(userId, id));
}
