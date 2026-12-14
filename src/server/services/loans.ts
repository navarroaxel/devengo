import "server-only";
import Decimal from "decimal.js";
import { and, asc, eq } from "drizzle-orm";
import { LOAN_ACCOUNT_PREFIX, outstanding, type LoanView } from "@/lib/loans";
import { getDb } from "@/server/db";
import { loan, loanPayment } from "@/server/db/schema";

const trim = (d: Decimal) => d.toFixed();

export async function listLoans(userId: string): Promise<LoanView[]> {
  const db = getDb();
  const [loans, pays] = await Promise.all([
    db
      .select()
      .from(loan)
      .where(eq(loan.userId, userId))
      .orderBy(asc(loan.date)),
    db
      .select({ p: loanPayment })
      .from(loanPayment)
      .innerJoin(loan, eq(loan.id, loanPayment.loanId))
      .where(eq(loan.userId, userId))
      .orderBy(asc(loanPayment.date)),
  ]);
  return loans.map((l) => {
    const mine = pays.map((x) => x.p).filter((p) => p.loanId === l.id);
    const left = outstanding(
      l.principal,
      mine.map((p) => p.amount),
    );
    return {
      id: l.id,
      counterparty: l.counterparty,
      direction: l.direction,
      currency: l.currency,
      notes: l.notes,
      date: l.date,
      principal: trim(new Decimal(l.principal)),
      paid: trim(new Decimal(l.principal).minus(left)),
      outstanding: trim(left),
      payments: mine.map((p) => ({
        id: p.id,
        date: p.date,
        amount: trim(new Decimal(p.amount)),
        notes: p.notes,
      })),
    };
  });
}

/**
 * Loans as ledger rows for the net worth engine: one internal account per
 * counterparty. A borrowed loan is -principal on its date and +payment on each
 * payment; a lent one is the mirror image. The user never sees these accounts.
 */
export async function loanNwRows(userId: string) {
  const list = await listLoans(userId);
  const accounts = list.map((l) => ({
    id: `${LOAN_ACCOUNT_PREFIX}${l.id}`,
    name: l.counterparty,
    type: l.direction === "lent" ? "receivable" : "credit_card",
    currency: l.currency,
  }));
  const cash = list.flatMap((l) => {
    const sign = l.direction === "lent" ? 1 : -1;
    const accountId = `${LOAN_ACCOUNT_PREFIX}${l.id}`;
    return [
      {
        accountId,
        date: l.date,
        amount: new Decimal(l.principal).times(sign).toFixed(),
        currency: l.currency,
      },
      ...l.payments.map((p) => ({
        accountId,
        date: p.date,
        amount: new Decimal(p.amount).times(-sign).toFixed(),
        currency: l.currency,
      })),
    ];
  });
  return { accounts, cash };
}

type LoanValues = Omit<
  typeof loan.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

const owned = async (userId: string, id: string) => {
  const [l] = await getDb()
    .select({ id: loan.id })
    .from(loan)
    .where(and(eq(loan.id, id), eq(loan.userId, userId)));
  return !!l;
};

/** Creates or updates a loan; false when `id` is not the user's. */
export async function saveLoanRow(
  userId: string,
  id: string | null,
  values: LoanValues,
): Promise<boolean> {
  const db = getDb();
  if (!id) {
    await db.insert(loan).values({ ...values, userId });
    return true;
  }
  if (!(await owned(userId, id))) return false;
  await db
    .update(loan)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(loan.id, id));
  return true;
}

export async function deleteLoanRow(userId: string, id: string) {
  if (!(await owned(userId, id))) return false;
  await getDb().delete(loan).where(eq(loan.id, id));
  return true;
}

export async function addLoanPaymentRow(
  userId: string,
  values: Omit<
    typeof loanPayment.$inferInsert,
    "id" | "createdAt" | "updatedAt"
  >,
) {
  if (!(await owned(userId, values.loanId))) return false;
  await getDb().insert(loanPayment).values(values);
  return true;
}

export async function deleteLoanPaymentRow(userId: string, id: string) {
  const db = getDb();
  const [p] = await db
    .select({ loanId: loanPayment.loanId })
    .from(loanPayment)
    .where(eq(loanPayment.id, id));
  if (!p || !(await owned(userId, p.loanId))) return false;
  await db.delete(loanPayment).where(eq(loanPayment.id, id));
  return true;
}
