"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { baseCurrencySchema } from "@/lib/schemas/settings";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { user } from "@/server/db/schema";

export async function updateBaseCurrency(input: string) {
  const session = await requireSession();
  const parsed = baseCurrencySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  await getDb()
    .update(user)
    .set({ baseCurrency: parsed.data, updatedAt: new Date() })
    .where(eq(user.id, session.user.id));
  return { ok: true as const };
}

export async function updateStablecoinPeg(value: boolean) {
  const session = await requireSession();
  await getDb()
    .update(user)
    .set({ stablecoinPeg: value === true, updatedAt: new Date() })
    .where(eq(user.id, session.user.id));
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Goal share of assets in variable income, 0-100; null clears it. */
export async function updateVariableIncomeTarget(value: number | null) {
  const session = await requireSession();
  if (value !== null && !(value >= 0 && value <= 100)) {
    return { ok: false as const };
  }
  await getDb()
    .update(user)
    .set({
      variableIncomeTarget: value === null ? null : value.toFixed(2),
      updatedAt: new Date(),
    })
    .where(eq(user.id, session.user.id));
  revalidatePath("/", "layout");
  return { ok: true as const };
}
