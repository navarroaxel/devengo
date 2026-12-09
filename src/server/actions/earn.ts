"use server";

import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import { earnDepositSchema } from "@/lib/schemas/earn";
import { requireSession } from "@/server/auth";
import {
  accrueEarn,
  deleteEarnDepositRow,
  saveEarnDepositRow,
  setEarnDepositActive,
} from "@/server/services/earn";

const dec = (v: string) => v.replace(",", ".");
const refresh = () => revalidatePath("/", "layout");

export async function saveEarnDeposit(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = earnDepositSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  try {
    const saved = await saveEarnDepositRow(session.user.id, id, {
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
    });
    if (!saved) return { ok: false as const };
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
    await deleteEarnDepositRow(session.user.id, id);
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function setEarnActive(id: string, isActive: boolean) {
  const session = await requireSession();
  await setEarnDepositActive(session.user.id, id, isActive);
  refresh();
  return { ok: true as const };
}

export async function accrueMyEarn() {
  const session = await requireSession();
  const r = await accrueEarn(businessToday(), session.user.id);
  refresh();
  return { ok: r.failed.length === 0, payouts: r.payouts };
}
