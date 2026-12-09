import "server-only";
import Decimal from "decimal.js";
import { and, asc, eq } from "drizzle-orm";
import { outstanding, type DebtView } from "@/lib/debts";
import { getDb } from "@/server/db";
import { debt, debtPayment } from "@/server/db/schema";

const trim = (d: Decimal) => d.toFixed();

export async function listDebts(userId: string): Promise<DebtView[]> {
  const db = getDb();
  const [debts, pays] = await Promise.all([
    db
      .select()
      .from(debt)
      .where(eq(debt.userId, userId))
      .orderBy(asc(debt.date)),
    db
      .select({ p: debtPayment })
      .from(debtPayment)
      .innerJoin(debt, eq(debt.id, debtPayment.debtId))
      .where(eq(debt.userId, userId))
      .orderBy(asc(debtPayment.date)),
  ]);
  return debts.map((d) => {
    const mine = pays.map((x) => x.p).filter((p) => p.debtId === d.id);
    const left = outstanding(
      d.amount,
      mine.map((p) => p.amount),
    );
    return {
      id: d.id,
      creditor: d.creditor,
      currency: d.currency,
      note: d.note,
      date: d.date,
      amount: trim(new Decimal(d.amount)),
      paid: trim(new Decimal(d.amount).minus(left)),
      outstanding: trim(left),
      payments: mine.map((p) => ({
        id: p.id,
        date: p.date,
        amount: trim(new Decimal(p.amount)),
        note: p.note,
      })),
    };
  });
}

/**
 * Debts expressed as ledger rows for the net worth engine: one internal
 * "debt" account per creditor, -amount on the debt date and +payment on each
 * payment date. The user never sees these accounts.
 */
export async function debtNwRows(userId: string) {
  const list = await listDebts(userId);
  const accounts = list.map((d) => ({
    id: `debt:${d.id}`,
    name: d.creditor,
    type: "credit_card" as const,
    currency: d.currency,
  }));
  const cash = list.flatMap((d) => [
    {
      accountId: `debt:${d.id}`,
      date: d.date,
      amount: new Decimal(d.amount).neg().toFixed(),
      currency: d.currency,
    },
    ...d.payments.map((p) => ({
      accountId: `debt:${d.id}`,
      date: p.date,
      amount: p.amount,
      currency: d.currency,
    })),
  ]);
  return { accounts, cash };
}

type DebtValues = Omit<
  typeof debt.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

const owned = async (userId: string, id: string) => {
  const [d] = await getDb()
    .select({ id: debt.id })
    .from(debt)
    .where(and(eq(debt.id, id), eq(debt.userId, userId)));
  return !!d;
};

/** Creates or updates a debt; false when `id` is not the user's. */
export async function saveDebtRow(
  userId: string,
  id: string | null,
  values: DebtValues,
): Promise<boolean> {
  const db = getDb();
  if (!id) {
    await db.insert(debt).values({ ...values, userId });
    return true;
  }
  if (!(await owned(userId, id))) return false;
  await db
    .update(debt)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(debt.id, id));
  return true;
}

export async function deleteDebtRow(userId: string, id: string) {
  if (!(await owned(userId, id))) return false;
  await getDb().delete(debt).where(eq(debt.id, id));
  return true;
}

export async function addDebtPaymentRow(
  userId: string,
  values: Omit<
    typeof debtPayment.$inferInsert,
    "id" | "createdAt" | "updatedAt"
  >,
) {
  if (!(await owned(userId, values.debtId))) return false;
  await getDb().insert(debtPayment).values(values);
  return true;
}

export async function deleteDebtPaymentRow(userId: string, id: string) {
  const db = getDb();
  const [p] = await db
    .select({ debtId: debtPayment.debtId })
    .from(debtPayment)
    .where(eq(debtPayment.id, id));
  if (!p || !(await owned(userId, p.debtId))) return false;
  await db.delete(debtPayment).where(eq(debtPayment.id, id));
  return true;
}
