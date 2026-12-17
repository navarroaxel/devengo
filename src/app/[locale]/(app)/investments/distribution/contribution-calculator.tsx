"use client";

import Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AmountInput } from "@/components/amount-input";
import { formatMoney } from "@/lib/money";
import { splitContribution } from "@/lib/rebalance";

/**
 * "I'm about to invest this much: where does it go?" Splits the amount so
 * the portfolio ends as close to the goal as it can without selling.
 */
export function ContributionCalculator({
  variable,
  fixed,
  target,
  currency,
  locale,
}: {
  /** Plain amounts held on each side, in `currency`. */
  variable: string;
  fixed: string;
  target: number;
  currency: string;
  locale: string;
}) {
  const t = useTranslations("Distribution");
  const [amount, setAmount] = useState("");
  const valid = /^\d+(\.\d+)?$/.test(amount) && Number(amount) > 0;
  const split = valid
    ? splitContribution(
        {
          variable: new Decimal(variable),
          fixed: new Decimal(fixed),
          target,
        },
        new Decimal(amount),
      )
    : null;
  const money = (v: Decimal) => formatMoney(v.toFixed(2), currency, locale);
  const pct = (v: Decimal) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v.toNumber())} %`;

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        {t("contributionLabel", { currency })}
        <AmountInput
          value={amount}
          onValueChange={setAmount}
          className="w-40"
        />
      </label>
      {split && (
        <div aria-live="polite" className="text-sm">
          <dl className="grid max-w-sm grid-cols-2 gap-1">
            <dt>{t("side.variable")}</dt>
            <dd className="text-right tabular-nums">{money(split.variable)}</dd>
            <dt>{t("side.fixed")}</dt>
            <dd className="text-right tabular-nums">{money(split.fixed)}</dd>
          </dl>
          <p className="mt-1 text-muted-foreground">
            {t("contributionAfter", { value: pct(split.after) })}
          </p>
        </div>
      )}
    </div>
  );
}
