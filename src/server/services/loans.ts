import "server-only";
import Decimal from "decimal.js";
import { and, asc, eq, sql } from "drizzle-orm";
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

export type LoanWriteResult =
  { ok: true } | { ok: false; error?: "exceedsBalance" };

// Payments already registered against a loan, as a correlated subquery.
const paidSoFar = sql`coalesce((select sum(${loanPayment.amount}) from ${loanPayment} where ${loanPayment.loanId} = ${loan.id}), 0)`;

/**
 * Creates or updates a loan; `{ ok: false }` when `id` is not the user's. An
 * edit cannot set the principal below what was already paid: the ledger would
 * show a balance on the wrong side of zero.
 */
export async function saveLoanRow(
  userId: string,
  id: string | null,
  values: LoanValues,
): Promise<LoanWriteResult> {
  const db = getDb();
  if (!id) {
    await db.insert(loan).values({ ...values, userId });
    return { ok: true };
  }
  if (!(await owned(userId, id))) return { ok: false };
  const updated = await db
    .update(loan)
    .set({ ...values, updatedAt: new Date() })
    .where(
      and(
        eq(loan.id, id),
        sql`${paidSoFar} <= ${new Decimal(values.principal).toFixed()}::numeric`,
      ),
    )
    .returning({ id: loan.id });
  return updated.length === 1
    ? { ok: true }
    : { ok: false, error: "exceedsBalance" };
}

export async function deleteLoanRow(
  userId: string,
  id: string,
): Promise<LoanWriteResult> {
  if (!(await owned(userId, id))) return { ok: false };
  await getDb().delete(loan).where(eq(loan.id, id));
  return { ok: true };
}

/**
 * Registers a payment (or a collection, on a lent loan). One conditional
 * INSERT ... SELECT, so the balance check and the write are a single atomic
 * statement: a payment above what is still outstanding would push the net
 * worth ledger past zero, and two concurrent requests cannot both slip in.
 */
export async function addLoanPaymentRow(
  userId: string,
  values: Omit<
    typeof loanPayment.$inferInsert,
    "id" | "createdAt" | "updatedAt"
  >,
): Promise<LoanWriteResult> {
  const db = getDb();
  if (!(await owned(userId, values.loanId))) return { ok: false };
  const amount = new Decimal(values.amount).toFixed();
  const inserted = await db
    .insert(loanPayment)
    .select(
      db
        // Drizzle requires every column, in table order, even the defaulted ones.
        .select({
          id: sql<string>`gen_random_uuid()`.as("id"),
          loanId: loan.id,
          date: sql<string>`${values.date}::date`.as("date"),
          amount: sql<string>`${amount}::numeric`.as("amount"),
          notes: sql<string>`${values.notes ?? ""}`.as("notes"),
          createdAt: sql<Date>`now()`.as("created_at"),
          updatedAt: sql<Date>`now()`.as("updated_at"),
        })
        .from(loan)
        .where(
          and(
            eq(loan.id, values.loanId),
            eq(loan.userId, userId),
            sql`${loan.principal} - ${paidSoFar} >= ${amount}::numeric`,
          ),
        ),
    )
    .returning({ id: loanPayment.id });
  return inserted.length === 1
    ? { ok: true }
    : { ok: false, error: "exceedsBalance" };
}

export async function deleteLoanPaymentRow(
  userId: string,
  id: string,
): Promise<LoanWriteResult> {
  const db = getDb();
  const [p] = await db
    .select({ loanId: loanPayment.loanId })
    .from(loanPayment)
    .where(eq(loanPayment.id, id));
  if (!p || !(await owned(userId, p.loanId))) return { ok: false };
  await db.delete(loanPayment).where(eq(loanPayment.id, id));
  return { ok: true };
}
