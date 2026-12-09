import "server-only";
import Decimal from "decimal.js";
import { asc, eq } from "drizzle-orm";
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
