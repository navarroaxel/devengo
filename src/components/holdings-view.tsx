import type { ReactNode } from "react";
import Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import { daysBetween } from "@/lib/bills/recurrence";
import {
  HoldingRow,
  type LotLabels,
  type LotView,
  type PaymentLabels,
  type PaymentView,
} from "@/components/holding-row";
import { HoldingActions } from "@/components/holding-actions";
import {
  HoldingsFilters,
  type FilterOption,
} from "@/components/holdings-filters";
import { HoldingsSearch } from "@/components/holdings-search";
import {
  PlatformFilter,
  type PlatformOption,
} from "@/components/platform-filter";
import { buttonVariants } from "@/components/ui/button";
import { AssetLogo } from "@/components/asset-logo";
import { PlatformLogo } from "@/components/platform-logo";
import {
  filterHoldings,
  holdingRent,
  type HoldingFilters,
} from "@/lib/investments/filter-holdings";
import { underlying } from "@/lib/investments/exposure";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import type { getHoldings, Holding } from "@/server/services/investments";

const STALE_DAYS = 7;

/** Holdings grouped by account and asset type; shared by Investments and Crypto. */
// The table scrolls sideways on a phone and the actions are its last column,
// so pin them to the right edge (opaque, with a soft edge) instead of leaving
// them off screen. From md up everything fits and nothing is pinned. The
// cell is opaque so the table scrolls under it; on striped rows it mixes the
// same stripe colour (the row's own is translucent).
const ACTIONS_STICKY =
  "max-md:sticky max-md:right-0 max-md:bg-background max-md:group-even:bg-[color-mix(in_oklab,var(--color-muted)_40%,var(--color-background))] max-md:shadow-[-8px_0_8px_-8px_rgb(0_0_0/0.2)]";

export async function HoldingsView({
  result,
  locale,
  today,
  emptyKey = "emptyHoldings",
  filters = {},
  actions,
  accountBadges = {},
  addTxnHref,
}: {
  result: Awaited<ReturnType<typeof getHoldings>>;
  locale: string;
  today: string;
  emptyKey?: "emptyHoldings" | "emptyCrypto";
  /** Text, asset-type and rent-type filters from the URL. */
  filters?: HoldingFilters;
  /** Sits at the right of the total line (e.g. the refresh button). */
  actions?: ReactNode;
  /** Transactions page to add to; with one platform chosen, a shortcut to it. */
  addTxnHref?: string;
  /** Shown right after an account's balance, by account id. */
  accountBadges?: Record<string, ReactNode>;
}) {
  const t = await getTranslations("Investments");
  const { target } = result;
  const { groups, total } = filterHoldings(
    result.groups,
    result.total,
    filters,
  );
  const query = filters.query ?? "";

  // Options come from everything held, not from what the filters left visible.
  const td = await getTranslations("Dashboard");
  const allRows = result.groups.flatMap((g) =>
    g.types.flatMap((ty) => ty.rows),
  );
  const countBy = (key: (h: Holding) => string) => {
    const m = new Map<string, number>();
    for (const h of allRows) m.set(key(h), (m.get(key(h)) ?? 0) + 1);
    return m;
  };
  const typeOptions: FilterOption[] = [...countBy((h) => h.type)].map(
    ([value, count]) => ({ value, label: t(`type.${value}`), count }),
  );
  // One option per exchange or broker, the biggest first.
  const platformOptions: PlatformOption[] = [...result.groups]
    .sort((a, b) => b.baseValue.comparedTo(a.baseValue))
    .map((g) => ({
      id: g.accountId,
      name: g.accountName,
      count: g.types.reduce((n, ty) => n + ty.rows.length, 0),
    }));
  const onlyPlatform =
    filters.accounts?.length === 1
      ? platformOptions.find((p) => p.id === filters.accounts![0])
      : undefined;
  const rentOrder = [
    "usd_s",
    "usd_var",
    "usd_fixed",
    "ars_fixed",
    "btc",
    "nexo",
    "crypto_other",
  ];
  const rentOptions: FilterOption[] = [...countBy((h) => holdingRent(h))]
    .sort((a, b) => rentOrder.indexOf(a[0]) - rentOrder.indexOf(b[0]))
    .map(([value, count]) => ({ value, label: td(`rent.${value}`), count }));
  // The FX rate type only matters for ARS conversions; show plain USD.
  const baseLabel = target.currency;
  // The base column only adds information when a row is in another currency.
  const showBase = (rows: { currency: string }[]) =>
    rows.some((r) => r.currency !== target.currency);
  const qty = (v: { toNumber(): number }) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(
      v.toNumber(),
    );
  const pct = (a: number) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 1,
      signDisplay: "exceptZero",
    }).format(a);
  const labels: LotLabels = {
    expand: t("showPurchases"),
    collapse: t("hidePurchases"),
    date: t("purchaseDate"),
    price: t("purchasePrice"),
    quantity: t("quantity"),
    gain: t("gainLoss"),
    value: t("value"),
  };
  const paymentLabels: PaymentLabels = {
    title: t("paymentSchedule"),
    next: t("nextPayment"),
    date: t("paymentDate"),
    interest: t("interest"),
    amortization: t("amortization"),
    total: t("paymentTotal"),
    remaining: t("remainingPayments"),
    showAll: t("showAllPayments"),
    showFewer: t("showFewerPayments"),
  };
  const paymentViews = (h: Holding): PaymentView[] =>
    h.payments.map((p) => ({
      key: p.date,
      date: p.date,
      interest: formatMoney(p.interest.toFixed(), h.currency, locale),
      amortization: formatMoney(p.amortization.toFixed(), h.currency, locale),
      total: formatMoney(p.total.toFixed(), h.currency, locale),
    }));
  // Each lot is valued at today's price, so its gain is value minus what it cost.
  const lotViews = (h: Holding): LotView[] =>
    h.lots.map((l, i) => {
      const value = h.price ? l.quantity.mul(h.price).div(h.divisor) : null;
      const gain = value ? value.minus(l.cost) : null;
      return {
        key: `${l.kind}-${l.date}-${i}`,
        date: l.kind === "interest" ? t("interestLot") : l.date,
        price: l.unitPrice
          ? formatMoney(l.unitPrice.toFixed(), h.currency, locale)
          : "—",
        quantity: qty(l.quantity),
        gain: gain ? formatMoney(gain.toFixed(), h.currency, locale) : null,
        gainPct: gain && l.cost.gt(0) ? pct(gain.div(l.cost).toNumber()) : null,
        gainUp: gain ? gain.gte(0) : null,
        value: value ? formatMoney(value.toFixed(), h.currency, locale) : "—",
      };
    });

  return (
    <>
      {result.groups.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {platformOptions.length > 1 && (
            <PlatformFilter options={platformOptions} />
          )}
          <HoldingsSearch />
          <HoldingsFilters
            types={typeOptions}
            rents={rentOptions}
            accounts={platformOptions.map((p) => ({
              value: p.id,
              label: p.name,
              count: p.count,
            }))}
          />
        </div>
      )}
      {result.groups.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground">{t(emptyKey)}</p>
          {actions}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground">
            {t("noMatches", { query: query.trim() })}
          </p>
          {actions}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-lg">
              {t("total")} ({baseLabel}):{" "}
              <strong>
                {formatMoney(total.toFixed(), target.currency, locale)}
              </strong>
            </p>
            <div className="flex items-center gap-2">
              {onlyPlatform && addTxnHref && (
                <Link
                  href={`${addTxnHref}?accountId=${onlyPlatform.id}&new=buy`}
                  className={buttonVariants({ size: "sm" })}
                >
                  {t("addTxn")}
                </Link>
              )}
              {actions}
            </div>
          </div>
          {groups.map((g) => (
            <section key={g.accountId} className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2 text-lg font-medium">
                <PlatformLogo
                  accountName={g.accountName}
                  size={24}
                  generic={false}
                />
                {g.accountName} ·{" "}
                <span data-testid="account-balance">
                  {formatMoney(g.baseValue.toFixed(), target.currency, locale)}
                </span>
                {accountBadges[g.accountId]}
              </h2>
              {g.types.map((ty) => (
                <div key={ty.type} className="overflow-x-auto">
                  <h3 className="mb-1 text-sm font-medium text-muted-foreground">
                    {t(`type.${ty.type}`)} ·{" "}
                    {formatMoney(
                      ty.baseValue.toFixed(),
                      target.currency,
                      locale,
                    )}
                  </h3>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left [&>th]:px-2">
                        <th className="w-6" />
                        <th className="py-1">{t("symbol")}</th>
                        <th className="text-right">{t("quantity")}</th>
                        <th className="text-right">{t("avgCost")}</th>
                        <th className="text-right">{t("price")}</th>
                        <th className="text-right">{t("value")}</th>
                        <th className="text-right">{t("unrealized")}</th>
                        {showBase(ty.rows) && (
                          <th className="text-right">{baseLabel}</th>
                        )}
                        <th className={ACTIONS_STICKY}>
                          <span className="sr-only">{t("actions")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ty.rows.map((h) => {
                        const stale = h.priceDate
                          ? daysBetween(h.priceDate, today) > STALE_DAYS
                          : false;
                        const up = h.unrealized?.gte(0);
                        return (
                          <HoldingRow
                            key={`${h.accountId}-${h.instrumentId}`}
                            lots={lotViews(h)}
                            labels={labels}
                            payments={paymentViews(h)}
                            paymentLabels={paymentLabels}
                            remainingTotal={formatMoney(
                              h.payments
                                .reduce(
                                  (s, p) => s.plus(p.total),
                                  new Decimal(0),
                                )
                                .toFixed(),
                              h.currency,
                              locale,
                            )}
                            columns={showBase(ty.rows) ? 9 : 8}
                            cells={
                              <>
                                <td className="py-1">
                                  <div className="flex items-center gap-2.5">
                                    <AssetLogo symbol={h.symbol} />
                                    <div>
                                      <Link
                                        href={`/investments/asset?s=${encodeURIComponent(underlying(h.symbol))}`}
                                        className="font-medium hover:underline"
                                      >
                                        {h.symbol}
                                      </Link>
                                      <div className="text-xs text-muted-foreground">
                                        {h.name}
                                      </div>
                                      {h.position.oversold && (
                                        <div className="text-xs text-amber-600">
                                          {t("oversold")}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="text-right tabular-nums">
                                  {qty(h.position.quantity)}
                                </td>
                                <td className="text-right tabular-nums">
                                  {formatMoney(
                                    h.position.avgCost.toFixed(),
                                    h.currency,
                                    locale,
                                  )}
                                </td>
                                <td className="text-right tabular-nums">
                                  {h.price ? (
                                    <>
                                      {formatMoney(h.price, h.currency, locale)}
                                      {stale && (
                                        // Only a warning mark; the date is in the tooltip.
                                        <span
                                          className="ml-1 text-xs text-amber-600"
                                          title={h.priceDate ?? undefined}
                                        >
                                          ⚠
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className="text-muted-foreground">
                                      {t("noPrice")}
                                    </span>
                                  )}
                                </td>
                                <td className="text-right tabular-nums">
                                  {h.marketValue
                                    ? formatMoney(
                                        h.marketValue.toFixed(),
                                        h.currency,
                                        locale,
                                      )
                                    : "—"}
                                </td>
                                <td
                                  className={`text-right tabular-nums ${h.unrealized ? (up ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400") : ""}`}
                                >
                                  {h.unrealized ? (
                                    <>
                                      {formatMoney(
                                        h.unrealized.toFixed(),
                                        h.currency,
                                        locale,
                                      )}
                                      {h.position.costBasis.gt(0) && (
                                        <div className="text-xs">
                                          {pct(
                                            h.unrealized
                                              .div(h.position.costBasis)
                                              .toNumber(),
                                          )}
                                        </div>
                                      )}
                                    </>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                {showBase(ty.rows) && (
                                  <td className="text-right tabular-nums">
                                    {h.baseValue
                                      ? formatMoney(
                                          h.baseValue.toFixed(),
                                          target.currency,
                                          locale,
                                        )
                                      : "—"}
                                  </td>
                                )}
                                <td className={`text-right ${ACTIONS_STICKY}`}>
                                  <HoldingActions
                                    accountId={h.accountId}
                                    accountName={h.accountName}
                                    instrumentId={h.instrumentId}
                                    symbol={h.symbol}
                                    currency={h.currency}
                                    divisor={h.divisor}
                                    held={Decimal.max(
                                      h.position.quantity,
                                      0,
                                    ).toFixed()}
                                    lastPrice={h.price}
                                    priceDate={h.priceDate}
                                    priceStale={stale}
                                    locale={locale}
                                  />
                                </td>
                              </>
                            }
                          />
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          ))}
          <p className="text-xs text-muted-foreground">{t("pricesNote")}</p>
        </>
      )}
    </>
  );
}
