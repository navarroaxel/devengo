import { LOAN_ACCOUNT_PREFIX } from "@/lib/loans";
import { pickCurrency } from "@/lib/display-currency";
import { formatMoney } from "@/lib/money";
import { GoalForm } from "./goal-form";
import Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import {
  foldSlices,
  incomeSide,
  rentType,
  cryptoShare,
  variableIncomeGoal,
  type RentType,
} from "@/lib/distribution";
import type { NetWorth } from "@/lib/networth";
import { getHoldings } from "@/server/services/investments";
import { dbRateLookup } from "@/server/services/fx-db";
import { performanceKey } from "@/lib/investments/performance";
import { DonutChart, type DonutSlice } from "./distribution-donut";
import { Rebalance } from "./rebalance";

// Colors follow the entity, never its rank: each key keeps its slot as the data
// changes. Keys past the eight slots land in the neutral "other" slice.
const TYPE_SLOTS = [
  "on",
  "stablecoin",
  "bond",
  "crypto",
  "etf",
  "stock",
  "cedear",
  "cash",
];
// Brand-like colors for two types: USDT green, the US flag red and Argentina's sky blue (#74ACDF).
const TYPE_COLORS: Record<string, number> = {
  stablecoin: 14,
  stock: 15,
  bond: 16,
};
// Variable income is red (like Stocks in the type donut); USD-S takes the
// green slot, USD fixed the blue one and BTC yellow.
const RENT_COLORS: Record<string, number> = {
  usd_var: 15,
  usd_s: 3,
  usd_fixed: 1,
  btc: 4,
};
const RENT_SLOTS: RentType[] = [
  "usd_s",
  "usd_var",
  "usd_fixed",
  "ars_fixed",
  "btc",
  "nexo",
  "crypto_other",
];

// Colors that follow the broker, not its rank.
// Brand colors per broker (slots 9-12 are the donut's own): BullMarket deep
// blue (its site uses #1E27F3), Galicia orange, Cocos electric blue, Ualá
// pastel red, XTB red (#E30513 in its trademark), Coindepo sky blue (#24ADFA).
const BROKER_SLOTS: Record<string, number> = {
  BullMarket: 9,
  "Banco Galicia": 2,
  Cocos: 11,
  Ualá: 10,
  XTB: 12,
  Coindepo: 13,
};
// The rest avoid blues and reds so they never read as one of the above.
const FREE_SLOTS = [3, 4, 6, 7];

type Cur = "ARS" | "USD";
/** Three donuts: where the money sits by instrument type, rent type and broker. */
export async function Distribution({
  userId,
  today,
  cur,
  locale,
  nw,
  typeLabel,
  target,
}: {
  userId: string;
  today: string;
  cur: Cur;
  locale: string;
  nw: NetWorth;
  typeLabel: (k: string) => string;
  /** Goal share (0-100) of assets in variable income, if set. */
  target: number | null;
}) {
  const t = await getTranslations("Dashboard");
  const tg = await getTranslations("Distribution");

  const build = (
    items: { key: string; label: string; value: Decimal }[],
    slotOf: (key: string) => number,
  ): DonutSlice[] => {
    const labels = new Map(items.map((i) => [i.key, i.label]));
    return foldSlices(items, "other").map((s) => ({
      key: s.key,
      label: s.key === "other" ? t("other") : (labels.get(s.key) ?? s.key),
      slot: s.key === "other" ? 0 : slotOf(s.key),
      value: s.value.toNumber(),
      share: s.share,
    }));
  };
  const slotIn = (order: readonly string[]) => (k: string) => {
    const i = order.indexOf(k);
    return i >= 0 && i < 8 ? i + 1 : 0;
  };

  // 1. By instrument type (cash and positions; debts and receivables are not
  // investments).
  const byType = build(
    Object.entries(nw.byType)
      .filter(([k]) => k !== "debt" && k !== "receivable")
      .map(([k, v]) => ({
        key: k,
        label: typeLabel(k),
        value: pickCurrency(v, cur),
      })),
    (k) => TYPE_COLORS[k] ?? slotIn(TYPE_SLOTS)(k),
  );

  // 2. By broker / account. BullMarket is always blue and Banco Galicia
  // orange (palette slots 1 and 2); the rest take the remaining colors in the
  // order the accounts were created.
  // Internal loan accounts are not brokers.
  const brokerAccounts = nw.byAccount.filter(
    (a) => !a.accountId.startsWith(LOAN_ACCOUNT_PREFIX),
  );
  const accountSlots = new Map<string, number>();
  let free = 0;
  // Only accounts that show up in the donut take a free color.
  for (const a of brokerAccounts.filter((x) =>
    pickCurrency(x.value, cur).gt(0),
  ))
    accountSlots.set(
      a.accountId,
      BROKER_SLOTS[a.name] ?? FREE_SLOTS[free++] ?? 0,
    );
  const byAccount = build(
    brokerAccounts.map((a) => ({
      key: a.accountId,
      label: a.name,
      value: pickCurrency(a.value, cur),
    })),
    (k) => accountSlots.get(k) ?? 0,
  );

  // 3. By rent type: holdings valued in USD, rescaled to the chosen currency.
  const { groups } = await getHoldings(userId, today, "USD_MEP", {
    asOf: today,
  });
  // The MEP rate net worth is valued at. It used to be implied by the ratio of
  // the two totals, which is no rate at all when net worth is zero or tiny.
  const mepRate = cur === "USD" ? null : await usdToArs(today);
  const scale = cur === "USD" ? new Decimal(1) : (mepRate ?? new Decimal(1));
  const rent = new Map<string, Decimal>();
  // Per side of the goal, one entry per asset (its listings and accounts
  // together), for the rebalancing suggestions.
  const sides = {
    variable: new Map<string, Decimal>(),
    fixed: new Map<string, Decimal>(),
  };
  // Holdings on either side with no price or rate: counted as zero they would
  // tilt the plan, so the card asks for them to be valued first.
  let unvalued = 0;
  for (const row of groups.flatMap((g) => g.types.flatMap((ty) => ty.rows))) {
    if (!row.baseValue) {
      const side = incomeSide(rentType(row.type, row.symbol, row.currency));
      if (side) unvalued++;
      continue;
    }
    const k = rentType(row.type, row.symbol, row.currency);
    const value = row.baseValue.mul(scale);
    rent.set(k, (rent.get(k) ?? new Decimal(0)).plus(value));
    const side = incomeSide(k);
    if (side) {
      const key = performanceKey(row.symbol, row.type);
      sides[side].set(
        key,
        (sides[side].get(key) ?? new Decimal(0)).plus(value),
      );
    }
  }
  const sideItems = (side: "variable" | "fixed") =>
    [...sides[side]].map(([key, value]) => ({ key, value }));
  const sideTotal = (side: "variable" | "fixed") =>
    [...sides[side].values()].reduce((s, v) => s.plus(v), new Decimal(0));
  const cash = nw.byType.cash;
  if (cash) rent.set("cash", pickCurrency(cash, cur));
  const byRent = build(
    [...rent].map(([k, v]) => ({ key: k, label: t(`rent.${k}`), value: v })),
    (k) => RENT_COLORS[k] ?? slotIn([...RENT_SLOTS, "cash"])(k),
  );

  // Variable vs fixed income only; cash, stablecoins and crypto stay out.
  const { current, gap } = variableIncomeGoal(rent, target);
  const crypto = cryptoShare(rent);
  const fmt = (v: Decimal.Value) => formatMoney(v.toString(), cur, locale);
  const pctFmt = (v: Decimal) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v.toNumber())} %`;

  const common = { currency: cur, locale, tableLabel: t("viewTable") };
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{tg("goalTitle")}</h2>
            <GoalForm current={target} />
          </div>
          <div className="relative h-3 rounded-full bg-muted">
            <div
              className="h-3 rounded-full bg-primary"
              style={{ width: `${Math.min(100, current.toNumber())}%` }}
            />
            {target !== null && (
              <div
                className="absolute -top-1 h-5 w-0.5 bg-foreground"
                style={{ left: `${Math.min(100, target)}%` }}
                title={pctFmt(new Decimal(target))}
              />
            )}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {tg("goalCurrent", { value: pctFmt(current) })}
            {target !== null &&
              ` · ${tg(gap.gt(0) ? "goalMissing" : "goalReached", {
                amount: fmt(gap.abs()),
                target: pctFmt(new Decimal(target)),
              })}`}
          </p>
        </section>
        <section className="rounded-xl border bg-card p-5">
          {/* Same height as the goal card's header (it holds the form) so the bars line up. */}
          <div className="mb-3 flex min-h-8 items-center">
            <h2 className="font-semibold">{tg("cryptoTitle")}</h2>
          </div>
          <div
            role="progressbar"
            aria-label={tg("cryptoTitle")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(crypto.toNumber())}
            className="h-3 rounded-full bg-muted"
          >
            <div
              className="h-3 rounded-full bg-primary"
              style={{ width: `${Math.min(100, crypto.toNumber())}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {tg("cryptoShare", { value: pctFmt(crypto) })}
          </p>
        </section>
      </div>
      {/* Without the rate the amounts would be USD read as pesos: no advice. */}
      {target !== null && (cur === "USD" || mepRate !== null) && (
        <Rebalance
          variable={sideTotal("variable")}
          fixed={sideTotal("fixed")}
          holdings={{
            variable: sideItems("variable"),
            fixed: sideItems("fixed"),
          }}
          target={target}
          unvalued={unvalued}
          cur={cur}
          locale={locale}
        />
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <DonutChart title={t("byType")} slices={byType} {...common} />
        <DonutChart title={t("byRent")} slices={byRent} {...common} />
        <DonutChart title={t("byBroker")} slices={byAccount} {...common} />
      </div>
    </div>
  );
}

/**
 * Pesos per dollar at the MEP rate in force on `date`; null if none is stored.
 * One row, not the whole history: this needs a single rate.
 */
async function usdToArs(date: string): Promise<Decimal | null> {
  const rate = await dbRateLookup(date, "mep");
  return rate == null ? null : new Decimal(rate);
}
