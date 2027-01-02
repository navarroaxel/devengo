import "server-only";
import Decimal from "decimal.js";
import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import { addDays } from "@/lib/bills/recurrence";
import { duePayouts, periodInterest, type EarnTerms } from "@/lib/earn";
import { getDb } from "@/server/db";
import {
  earnDeposit,
  financeAccount,
  instrument,
  investmentTxn,
} from "@/server/db/schema";

type Deposit = typeof earnDeposit.$inferSelect;

const terms = (d: Deposit): EarnTerms => ({
  principal: d.principal,
  ratePct: d.ratePct,
  everyDays: d.everyDays,
  compound: d.compound,
});

/** Interest already paid before the next payout (the compound base). */
async function accruedBefore(d: Deposit): Promise<Decimal> {
  const [r] = await getDb()
    .select({ total: sql<string>`coalesce(sum(${investmentTxn.quantity}), 0)` })
    .from(investmentTxn)
    .where(
      and(
        eq(investmentTxn.earnDepositId, d.id),
        eq(investmentTxn.type, "interest"),
        lt(investmentTxn.date, d.nextPayoutDate),
      ),
    );
  return new Decimal(r.total);
}

/**
 * Creates the interest rows for every payout due on or before `today` and
 * moves the schedule forward. Safe to re-run: the unique (deposit, date)
 * index skips payouts that already exist.
 */
export async function accrueDeposit(d: Deposit, today: string) {
  if (!d.isActive || !d.autoAccrue || d.nextPayoutDate > today) return 0;
  const db = getDb();
  const [inst] = await db
    .select({ currency: instrument.currency })
    .from(instrument)
    .where(eq(instrument.id, d.instrumentId));
  const accrued = d.compound ? await accruedBefore(d) : new Decimal(0);
  const { payouts, next, finished } = duePayouts(
    terms(d),
    d.nextPayoutDate,
    accrued,
    today,
    d.endDate,
  );

  if (payouts.length) {
    await db
      .insert(investmentTxn)
      .values(
        payouts.map((p) => ({
          userId: d.userId,
          accountId: d.accountId,
          instrumentId: d.instrumentId,
          date: p.date,
          type: "interest" as const,
          quantity: p.quantity,
          price: null,
          fees: "0",
          amount: "0", // paid in units, no cash movement
          currency: inst.currency,
          earnDepositId: d.id,
        })),
      )
      .onConflictDoNothing();
  }
  await db
    .update(earnDeposit)
    .set({
      nextPayoutDate: next,
      // A fixed term that has matured stops here.
      ...(finished ? { isActive: false } : {}),
      updatedAt: new Date(),
    })
    .where(eq(earnDeposit.id, d.id));
  return payouts.length;
}

export async function accrueEarn(today: string, userId?: string) {
  const rows = await getDb()
    .select()
    .from(earnDeposit)
    .where(userId ? eq(earnDeposit.userId, userId) : undefined);
  let payouts = 0;
  const failed: string[] = [];
  for (const d of rows) {
    try {
      payouts += await accrueDeposit(d, today);
    } catch (e) {
      failed.push(d.id);
      console.error("earn accrual failed", d.id, e);
    }
  }
  return { deposits: rows.length, payouts, failed };
}

export const listDeposits = (userId: string) =>
  getDb()
    .select({
      deposit: earnDeposit,
      accountName: financeAccount.name,
      symbol: instrument.symbol,
      currency: instrument.currency,
    })
    .from(earnDeposit)
    .innerJoin(financeAccount, eq(financeAccount.id, earnDeposit.accountId))
    .innerJoin(instrument, eq(instrument.id, earnDeposit.instrumentId))
    .where(eq(earnDeposit.userId, userId))
    // Active deposits first, by next payout. Paused ones go last, the most
    // recently paused first, so the oldest end up at the tail of the list.
    // (Pausing touches updatedAt; a paused deposit is otherwise left alone.)
    .orderBy(
      desc(earnDeposit.isActive),
      asc(
        sql`case when ${earnDeposit.isActive} then ${earnDeposit.nextPayoutDate} end`,
      ),
      asc(sql`case when ${earnDeposit.isActive} then ${earnDeposit.name} end`),
      desc(earnDeposit.updatedAt),
      asc(earnDeposit.name),
    );

/** Next payout per active deposit, with the estimated amount. */
export async function upcomingPayouts(
  userId: string,
  today: string,
  withinDays: number,
) {
  const until = addDays(today, withinDays);
  const rows = await listDeposits(userId);
  return rows
    .filter(({ deposit: d }) => d.isActive && d.nextPayoutDate <= until)
    .map(({ deposit: d, symbol, accountName }) => ({
      id: d.id,
      name: d.name,
      accountName,
      symbol,
      date: d.nextPayoutDate,
      estimate: periodInterest(d.principal, terms(d)).toFixed(),
    }));
}

/**
 * Payouts of active deposits that fall after today and up to `until`, in units
 * of each deposit's asset. Compounding deposits grow their base each payout.
 */
export async function projectedPayouts(userId: string, until: string) {
  const rows = await listDeposits(userId);
  return Promise.all(
    rows
      .filter(({ deposit: d }) => d.isActive)
      .map(async ({ deposit: d, symbol, accountName, currency }) => {
        const accrued = d.compound ? await accruedBefore(d) : new Decimal(0);
        const { payouts } = duePayouts(
          terms(d),
          d.nextPayoutDate,
          accrued,
          until,
          d.endDate,
        );
        return {
          instrumentId: d.instrumentId,
          symbol,
          accountName,
          currency,
          payouts,
        };
      }),
  );
}

type EarnDepositValues = Omit<
  typeof earnDeposit.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/**
 * Creates or updates a deposit. False when the account or instrument is not
 * the user's, so a deposit can never point at someone else's rows.
 */
export async function saveEarnDepositRow(
  userId: string,
  id: string | null,
  values: EarnDepositValues,
): Promise<boolean> {
  const db = getDb();
  const [acc] = await db
    .select({ id: financeAccount.id })
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.id, values.accountId),
        eq(financeAccount.userId, userId),
      ),
    );
  const [inst] = await db
    .select({ id: instrument.id })
    .from(instrument)
    .where(
      and(
        eq(instrument.id, values.instrumentId),
        eq(instrument.userId, userId),
      ),
    );
  if (!acc || !inst) return false;

  if (id) {
    await db
      .update(earnDeposit)
      .set({
        ...values,
        // The list orders paused deposits by when they stopped (updatedAt), so
        // editing a paused one must not bring it back to the top of them.
        updatedAt: sql`case when ${earnDeposit.isActive} then now() else ${earnDeposit.updatedAt} end`,
      })
      .where(and(eq(earnDeposit.id, id), eq(earnDeposit.userId, userId)));
  } else {
    await db.insert(earnDeposit).values({ ...values, userId });
  }
  return true;
}

export const deleteEarnDepositRow = (userId: string, id: string) =>
  getDb()
    .delete(earnDeposit)
    .where(and(eq(earnDeposit.id, id), eq(earnDeposit.userId, userId)));

export const setEarnDepositActive = (
  userId: string,
  id: string,
  isActive: boolean,
) =>
  getDb()
    .update(earnDeposit)
    .set({ isActive, updatedAt: new Date() })
    .where(and(eq(earnDeposit.id, id), eq(earnDeposit.userId, userId)));
