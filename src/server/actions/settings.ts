"use server";

import { revalidatePath } from "next/cache";
import { baseCurrencySchema } from "@/lib/schemas/settings";
import { requireSession } from "@/server/auth";
import { updateUserSettings } from "@/server/services/user-settings";

export async function updateBaseCurrency(input: string) {
  const session = await requireSession();
  const parsed = baseCurrencySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  await updateUserSettings(session.user.id, { baseCurrency: parsed.data });
  return { ok: true as const };
}

export async function updateStablecoinPeg(value: boolean) {
  const session = await requireSession();
  await updateUserSettings(session.user.id, { stablecoinPeg: value === true });
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Goal share of assets in variable income, 0-100; null clears it. */
export async function updateVariableIncomeTarget(value: number | null) {
  const session = await requireSession();
  if (value !== null && !(value >= 0 && value <= 100)) {
    return { ok: false as const };
  }
  await updateUserSettings(session.user.id, {
    variableIncomeTarget: value === null ? null : value.toFixed(2),
  });
  revalidatePath("/", "layout");
  return { ok: true as const };
}
