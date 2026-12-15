"use server";

import Decimal from "decimal.js";
import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import {
  transactionSchema,
  transferNoteSchema,
  transferSchema,
} from "@/lib/schemas/transaction";
import { requireSession } from "@/server/auth";
import {
  createTransferRows,
  deleteTransactionRows,
  saveTransactionRow,
  updateTransferDescription,
} from "@/server/services/transaction-writes";

const toDecimal = (v: string) => new Decimal(v.replace(",", "."));

export async function saveTransaction(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = transactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  const amount = toDecimal(v.amount);
  try {
    const saved = await saveTransactionRow(session.user.id, id, {
      date: v.date,
      accountId: v.accountId,
      categoryId: v.categoryId,
      amount: v.type === "expense" ? amount.neg() : amount,
      description: v.description,
    });
    if (!saved) return { ok: false as const };
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Deleting either leg of a transfer deletes both. */
export async function deleteTransaction(id: string) {
  const session = await requireSession();
  try {
    await deleteTransactionRows(session.user.id, id, businessToday());
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function createTransfer(input: unknown) {
  const session = await requireSession();
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  const created = await createTransferRows(session.user.id, {
    date: v.date,
    fromAccountId: v.fromAccountId,
    toAccountId: v.toAccountId,
    amountOut: toDecimal(v.amountOut),
    amountIn: toDecimal(v.amountIn),
    description: v.description,
  });
  if (!created) return { ok: false as const };
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Only the description of a transfer can change; see updateTransferDescription. */
export async function saveTransferNote(input: unknown) {
  const session = await requireSession();
  const parsed = transferNoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  try {
    const saved = await updateTransferDescription(
      session.user.id,
      parsed.data.id,
      parsed.data.description,
    );
    if (!saved) return { ok: false as const };
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}
