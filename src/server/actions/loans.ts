"use server";

import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import { loanPaymentSchema, loanSchema } from "@/lib/schemas/loan";
import { requireSession } from "@/server/auth";
import {
  addLoanPaymentRow,
  deleteLoanPaymentRow,
  deleteLoanRow,
  saveLoanRow,
} from "@/server/services/loans";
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

export async function saveLoan(id: string | null, input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = loanSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const values = { ...parsed.data, principal: num(parsed.data.principal) };
  return done(userId, await saveLoanRow(userId, id, values));
}

export async function deleteLoan(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  return done(userId, await deleteLoanRow(userId, id));
}

export async function addLoanPayment(input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = loanPaymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  return done(
    userId,
    await addLoanPaymentRow(userId, {
      ...parsed.data,
      amount: num(parsed.data.amount),
    }),
  );
}

export async function deleteLoanPayment(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  return done(userId, await deleteLoanPaymentRow(userId, id));
}
