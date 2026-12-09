"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import { earnDepositSchema } from "@/lib/schemas/earn";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { earnDeposit, financeAccount, instrument } from "@/server/db/schema";
import { accrueEarn } from "@/server/services/earn";

const dec = (v: string) => v.replace(",", ".");
const refresh = () => revalidatePath("/", "layout");

export async function saveEarnDeposit(id: string | null, input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = earnDepositSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  const db = getDb();

  // The account and instrument must belong to the user.
  const [acc] = await db
    .select({ id: financeAccount.id })
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.id, v.accountId),
        eq(financeAccount.userId, userId),
      ),
    );
  const [inst] = await db
    .select({ id: instrument.id })
    .from(instrument)
    .where(
      and(eq(instrument.id, v.instrumentId), eq(instrument.userId, userId)),
    );
  if (!acc || !inst) return { ok: false as const };

  const values = {
    name: v.name,
    accountId: v.accountId,
    instrumentId: v.instrumentId,
    principal: dec(v.principal),
    ratePct: dec(v.ratePct),
    everyDays: v.everyDays,
    compound: v.compound,
    nextPayoutDate: v.nextPayoutDate,
    endDate: v.endDate || null,
    autoAccrue: v.autoAccrue,
  };
  try {
    if (id) {
      await db
        .update(earnDeposit)
        .set({ ...values, updatedAt: new Date() })
        .where(and(eq(earnDeposit.id, id), eq(earnDeposit.userId, userId)));
    } else {
      await db.insert(earnDeposit).values({ ...values, userId });
    }
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

/** Interest rows already created stay (they're real holdings); only the schedule goes. */
export async function deleteEarnDeposit(id: string) {
  const session = await requireSession();
  try {
    await getDb()
      .delete(earnDeposit)
      .where(
        and(eq(earnDeposit.id, id), eq(earnDeposit.userId, session.user.id)),
      );
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function setEarnActive(id: string, isActive: boolean) {
  const session = await requireSession();
  await getDb()
    .update(earnDeposit)
    .set({ isActive, updatedAt: new Date() })
    .where(
      and(eq(earnDeposit.id, id), eq(earnDeposit.userId, session.user.id)),
    );
  refresh();
  return { ok: true as const };
}

export async function accrueMyEarn() {
  const session = await requireSession();
  const r = await accrueEarn(businessToday(), session.user.id);
  refresh();
  return { ok: r.failed.length === 0, payouts: r.payouts };
}
