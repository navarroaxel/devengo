import "server-only";
import { and, asc, eq, gte, notInArray } from "drizzle-orm";
import {
  historyDates,
  netWorthAt,
  type NetWorth,
  type NwData,
} from "@/lib/networth";
import { getDb } from "@/server/db";
import {
  financeAccount,
  instrument,
  investmentTxn,
  netWorthSnapshot,
  price,
  transaction,
  user,
} from "@/server/db/schema";
import { convert } from "./fx";
import { debtNwRows } from "./debts";
import { loadRateTable } from "./fx-db";

// Snapshots always store MEP-USD so history is comparable over time.
const SNAPSHOT_RATE = "mep" as const;

/** Everything needed to value the user's wealth at any date up to `upTo`. */
export async function loadNwData(
  userId: string,
  upTo: string,
): Promise<NwData & { firstDate: string | null }> {
  const db = getDb();
  const [allAccounts, allTx, allInv, insts, prices, [u], debts] =
    await Promise.all([
      db.select().from(financeAccount).where(eq(financeAccount.userId, userId)),
      db
        .select({
          accountId: transaction.accountId,
          date: transaction.date,
          amount: transaction.amount,
          currency: transaction.currency,
        })
        .from(transaction)
        .where(eq(transaction.userId, userId)),
      db.select().from(investmentTxn).where(eq(investmentTxn.userId, userId)),
      db.select().from(instrument).where(eq(instrument.userId, userId)),
      db
        .select({
          instrumentId: price.instrumentId,
          date: price.date,
          close: price.close,
        })
        .from(price)
        .innerJoin(instrument, eq(instrument.id, price.instrumentId))
        .where(eq(instrument.userId, userId))
        .orderBy(asc(price.date)),
      db
        .select({ peg: user.stablecoinPeg })
        .from(user)
        .where(eq(user.id, userId)),
      debtNwRows(userId),
    ]);

  // Bookkeeping accounts (invoiced income) are not part of the user's wealth.
  const accounts = allAccounts.filter((a) => !a.excludeFromNetWorth);
  const counted = new Set(accounts.map((a) => a.id));
  const tx = allTx.filter((t) => counted.has(t.accountId));
  const inv = allInv.filter((t) => counted.has(t.accountId));

  const rates = await loadRateTable(SNAPSHOT_RATE, upTo);
  const toArsUsd: NwData["toArsUsd"] = async (amount, cur, date) => {
    try {
      const [ars, usd] = await Promise.all([
        convert(amount, cur, "ARS", date, SNAPSHOT_RATE, rates),
        convert(amount, cur, "USD", date, SNAPSHOT_RATE, rates),
      ]);
      return { ars, usd };
    } catch {
      return null; // no rate yet for that date, or unsupported currency
    }
  };

  const priceMap: NwData["prices"] = new Map();
  for (const p of prices) {
    const list = priceMap.get(p.instrumentId) ?? [];
    // Several sources can quote the same day; the series keeps the last one read.
    if (list.at(-1)?.date === p.date) list[list.length - 1] = p;
    else list.push({ date: p.date, close: p.close });
    priceMap.set(p.instrumentId, list);
  }

  // Broker cash is the sum of derived investment amounts.
  const cash = [
    ...tx,
    ...debts.cash,
    ...inv.map((t) => ({
      accountId: t.accountId,
      date: t.date,
      amount: t.amount,
      currency: t.currency,
    })),
  ];
  const dates = [
    ...tx.map((t) => t.date),
    ...inv.map((t) => t.date),
    ...debts.cash.map((t) => t.date),
  ].sort();

  return {
    accounts: [
      ...accounts.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        currency: a.currency,
      })),
      ...debts.accounts,
    ],
    cash,
    inv: inv
      .filter((t) => t.instrumentId)
      .map((t) => ({
        accountId: t.accountId,
        instrumentId: t.instrumentId!,
        date: t.date,
        type: t.type,
        quantity: t.quantity,
        price: t.price,
        fees: t.fees,
        amount: t.amount,
      })),
    instruments: new Map(
      insts.map((i) => [
        i.id,
        {
          symbol: i.symbol,
          type: i.type,
          currency: i.currency,
          divisor: i.priceDivisor,
        },
      ]),
    ),
    prices: priceMap,
    stablecoinPeg: u?.peg ?? true,
    toArsUsd,
    firstDate: dates[0] ?? null,
  };
}

const serialize = (nw: NetWorth) => ({
  byAccount: nw.byAccount.map((a) => ({
    accountId: a.accountId,
    name: a.name,
    ars: a.value.ars.toFixed(),
    usd: a.value.usd.toFixed(),
  })),
  byType: Object.fromEntries(
    Object.entries(nw.byType).map(([k, v]) => [
      k,
      { ars: v.ars.toFixed(), usd: v.usd.toFixed() },
    ]),
  ),
  byCurrency: Object.fromEntries(
    Object.entries(nw.byCurrency).map(([k, v]) => [
      k,
      { ars: v.ars.toFixed(), usd: v.usd.toFixed() },
    ]),
  ),
  unconverted: nw.unconverted,
  unpriced: nw.unpriced,
});

async function save(userId: string, nw: NetWorth) {
  const row = {
    userId,
    date: nw.date,
    totalArs: nw.total.ars.toFixed(8),
    totalUsdMep: nw.total.usd.toFixed(8),
    breakdown: serialize(nw),
  };
  await getDb()
    .insert(netWorthSnapshot)
    .values(row)
    .onConflictDoUpdate({
      target: [netWorthSnapshot.userId, netWorthSnapshot.date],
      set: {
        totalArs: row.totalArs,
        totalUsdMep: row.totalUsdMep,
        breakdown: row.breakdown,
        updatedAt: new Date(),
      },
    });
}

/** Idempotent: one row per user per day. */
export async function snapshotToday(userId: string, today: string) {
  const data = await loadNwData(userId, today);
  const nw = await netWorthAt(data, today);
  await save(userId, nw);
  return nw;
}

/** Rebuilds history from the first transaction (weekly, daily when recent). */
export async function rebuildSnapshots(userId: string, today: string) {
  const data = await loadNwData(userId, today);
  if (!data.firstDate) return { snapshots: 0 };
  const dates = historyDates(data.firstDate, today);
  for (const date of dates) await save(userId, await netWorthAt(data, date));
  // The date grid moves with the first transaction date; snapshots left on dates
  // outside it would keep stale values and zig-zag the chart.
  await getDb()
    .delete(netWorthSnapshot)
    .where(
      and(
        eq(netWorthSnapshot.userId, userId),
        notInArray(netWorthSnapshot.date, dates),
      ),
    );
  return { snapshots: dates.length };
}

export async function snapshotAllUsers(today: string) {
  const users = await getDb().select({ id: user.id }).from(user);
  let ok = 0;
  const failed: string[] = [];
  for (const u of users) {
    try {
      await snapshotToday(u.id, today);
      ok++;
    } catch (e) {
      failed.push(u.id);
      console.error("snapshot failed", u.id, e);
    }
  }
  return { users: users.length, ok, failed: failed.length };
}

export async function listSnapshots(userId: string, from: string) {
  return getDb()
    .select({
      date: netWorthSnapshot.date,
      ars: netWorthSnapshot.totalArs,
      usd: netWorthSnapshot.totalUsdMep,
      breakdown: netWorthSnapshot.breakdown,
    })
    .from(netWorthSnapshot)
    .where(
      and(
        eq(netWorthSnapshot.userId, userId),
        gte(netWorthSnapshot.date, from),
      ),
    )
    .orderBy(asc(netWorthSnapshot.date));
}
