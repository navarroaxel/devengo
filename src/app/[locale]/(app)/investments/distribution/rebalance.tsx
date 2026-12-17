import type Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/money";
import {
  proRata,
  rebalancePlan,
  type Side,
  type Weighted,
} from "@/lib/rebalance";
import { ContributionCalculator } from "./contribution-calculator";

const OTHER = "__other";

/**
 * What to do about the gap to the variable-income goal: move money between
 * the two sides, or close it with new money alone, and how an amount about
 * to be invested should be split. Amounts are in the display currency.
 */
export async function Rebalance({
  variable,
  fixed,
  holdings,
  target,
  unvalued,
  cur,
  locale,
}: {
  variable: Decimal;
  fixed: Decimal;
  /** What is held on each side, one entry per asset. */
  holdings: Record<Side, Weighted[]>;
  target: number;
  /** Holdings of either side that could not be valued (no price or rate). */
  unvalued: number;
  cur: string;
  locale: string;
}) {
  const t = await getTranslations("Distribution");
  const plan = rebalancePlan({ variable, fixed, target });
  const money = (v: Decimal) => formatMoney(v.toFixed(2), cur, locale);
  const sell: Side | null =
    plan.buy === null ? null : plan.buy === "variable" ? "fixed" : "variable";

  const lines = (side: Side) => {
    const rows = proRata(holdings[side], plan.move, OTHER);
    if (rows.length === 0) return null;
    return (
      <ul className="mt-1 flex flex-col gap-0.5">
        {rows.map((r) => (
          <li key={r.key} className="flex justify-between gap-3">
            <span>{r.key === OTHER ? t("others") : r.key}</span>
            <span className="tabular-nums">{money(r.amount)}</span>
          </li>
        ))}
      </ul>
    );
  };

  if (unvalued > 0)
    return (
      <section className="flex flex-col gap-2 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">{t("rebalanceTitle")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("rebalanceUnvalued", { count: unvalued })}
        </p>
      </section>
    );

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <h2 className="font-semibold">{t("rebalanceTitle")}</h2>
      {variable.plus(fixed).lte(0) ? (
        // Nothing on either side: not "within the goal", there is no mix yet.
        <p className="text-sm text-muted-foreground">{t("rebalanceEmpty")}</p>
      ) : plan.buy === null || sell === null ? (
        <p className="text-sm text-muted-foreground">{t("onTarget")}</p>
      ) : (
        <div className="grid gap-4 text-sm md:grid-cols-2">
          <div>
            <h3 className="font-medium">{t("moveTitle")}</h3>
            <p className="text-muted-foreground">
              {t("moveText", {
                amount: money(plan.move),
                sell: t(`side.${sell}`),
                buy: t(`side.${plan.buy}`),
              })}
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="font-medium">
                  {t("sellFrom", { side: t(`side.${sell}`) })}
                </p>
                {lines(sell)}
              </div>
              <div>
                <p className="font-medium">
                  {t("buyInto", { side: t(`side.${plan.buy}`) })}
                </p>
                {lines(plan.buy) ?? (
                  <p className="mt-1 text-muted-foreground">
                    {t("nothingHeld")}
                  </p>
                )}
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {t("proRataNote")}
            </p>
          </div>
          <div>
            <h3 className="font-medium">{t("freshTitle")}</h3>
            <p className="text-muted-foreground">
              {plan.fresh
                ? t("freshText", {
                    amount: money(plan.fresh),
                    buy: t(`side.${plan.buy}`),
                  })
                : t("freshImpossible")}
            </p>
          </div>
        </div>
      )}
      <div className="border-t pt-4">
        <h3 className="mb-2 text-sm font-medium">{t("contributionTitle")}</h3>
        <ContributionCalculator
          variable={variable.toFixed()}
          fixed={fixed.toFixed()}
          target={target}
          currency={cur}
          locale={locale}
        />
      </div>
    </section>
  );
}
