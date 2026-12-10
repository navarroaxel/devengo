"use server";

import { revalidatePath } from "next/cache";
import { baseCurrencySchema } from "@/lib/schemas/settings";
import { isSpecialMarket, widgetPrefsSchema } from "@/lib/schemas/widgets";
import { liveBonds } from "@/server/providers/data912";
import { yahooLiveQuotes } from "@/server/providers/yahoo";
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

/** Saves the dashboard cards' tickers and tokens, checking each ticker has a quote. */
export async function updateWidgets(input: unknown) {
  const session = await requireSession();
  const parsed = widgetPrefsSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };

  // A symbol is valid if it is a sovereign bond we can quote or a Yahoo ticker.
  const tickers = parsed.data.markets.filter((s) => !isSpecialMarket(s));
  if (tickers.length > 0) {
    const bonds = await liveBonds().catch(() => new Map());
    const rest = tickers.filter((s) => !bonds.has(s));
    const found = new Set(
      rest.length > 0 ? (await yahooLiveQuotes(rest)).map((q) => q.symbol) : [],
    );
    const missing = rest.find((s) => !found.has(s));
    if (missing)
      return {
        ok: false as const,
        error: "unknownTicker" as const,
        ticker: missing,
      };
  }

  await updateUserSettings(session.user.id, { dashboardWidgets: parsed.data });
  revalidatePath("/", "layout");
  return { ok: true as const };
}
