"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { businessToday } from "@/lib/dates";
import { accountSchema } from "@/lib/schemas/account";
import { balanceAdjustSchema } from "@/lib/schemas/balance";
import { requireSession } from "@/server/auth";
import { deleteAccountRow, saveAccountRow } from "@/server/services/accounts";
import { adjustBalanceRow } from "@/server/services/balances";

export async function saveAccount(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  try {
    await saveAccountRow(session.user.id, id, {
      ...parsed.data,
      institution: parsed.data.institution || null,
    });
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Accounts are deactivated rather than deleted once transactions exist (Phase 3). */
export async function deleteAccount(id: string) {
  const session = await requireSession();
  try {
    await deleteAccountRow(session.user.id, id);
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/**
 * Brings an account's balance to what it really holds, with a movement that is
 * left out of income and spending. `error: "stale"` means the balance changed
 * since it was shown.
 */
export async function adjustBalance(input: unknown) {
  const session = await requireSession();
  const parsed = balanceAdjustSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const t = await getTranslations("Accounts");
  try {
    const r = await adjustBalanceRow(session.user.id, {
      accountId: parsed.data.accountId,
      currency: parsed.data.currency,
      calculated: parsed.data.calculated.replace(",", "."),
      actual: parsed.data.actual.replace(",", "."),
      date: businessToday(),
      description: t("adjustmentDescription"),
    });
    // Revalidated on every outcome: after "stale" the page must hold the new
    // balance, so reopening the dialog shows what changed.
    revalidatePath("/", "layout");
    return r;
  } catch {
    return { ok: false as const, error: "failed" as const };
  }
}
