import Decimal from "decimal.js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { addDays, daysBetween } from "@/lib/bills/recurrence";
import { displayCurrency, pickCurrency } from "@/lib/display-currency";
import { businessToday, monthRange, requestTime, shortDate } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { netWorthAt } from "@/lib/networth";
import { requireSession } from "@/server/auth";
import { listOccurrences } from "@/server/services/bills";
import { pendingBillsArs } from "@/server/services/pending-bills";
import { loadRateTable } from "@/server/services/fx-db";
import { listCategories } from "@/server/services/reference";
import { upcomingPayouts } from "@/server/services/earn";
import { loadNwData, listSnapshots } from "@/server/services/networth";
import { summarize } from "@/server/services/summary";
import { summaryRows } from "@/server/services/transactions";
import { Suspense } from "react";
import { NetWorthChart } from "./networth-chart";
import { LoansSection } from "./loans-section";
import { CryptoPrices } from "./crypto-prices";
import { FxRates } from "./fx-rates";
import { MarketPrices } from "./market-prices";
import { listLoans } from "@/server/services/loans";
import { getWidgetPrefs } from "@/server/services/user-settings";
import { RebuildHistory } from "./rebuild-history";
import { RefreshDashboard } from "./refresh-dashboard";
import { FxMajors } from "./fx-majors";
import { UsdtLiquidity } from "./usdt-liquidity";

export default async function DashboardPage({
  params,
  searchParams,
}: PageProps<"/[locale]/dashboard">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Dashboard");
  const ti = await getTranslations("Investments");
  const te = await getTranslations("Earn");
  const today = businessToday();
  const month = today.slice(0, 7);
  const { from, to } = monthRange(month);
  const sp = await searchParams;
  // ?cur= overrides the saved display currency for this view only.
  const cur = displayCurrency(
    sp.cur,
    (session.user as { baseCurrency?: string }).baseCurrency ?? "ARS",
  );
  const money = (v: Decimal.Value, c: string = cur) =>
    formatMoney(v, c, locale);

  const [data, snaps, rows, lookup, upcoming, cats, interest, loans, widgets] =
    await Promise.all([
      loadNwData(userId, today),
      listSnapshots(userId, addDays(today, -365)),
      summaryRows(userId, from, to),
      loadRateTable("mep", to),
      listOccurrences(userId, today, addDays(today, 14)),
      listCategories(userId),
      upcomingPayouts(userId, today, 30),
      listLoans(userId),
      getWidgetPrefs(userId),
    ]);
  // Read once the data is in: this is how fresh what follows is.
  const renderedAt = requestTime();
  const pending = await pendingBillsArs(userId, from, to, today, lookup);
  const nw = await netWorthAt(data, today);
  const month_ = await summarize(rows, lookup, "mep");
  const flow = cur === "ARS" ? month_.ars : month_.usd;

  const total = pickCurrency(nw.total, cur);
  const ref = [...snaps].reverse().find((s) => s.date <= addDays(today, -30));
  const prev = ref ? new Decimal(cur === "ARS" ? ref.ars : ref.usd) : null;
  const change =
    prev && !prev.isZero() ? total.minus(prev).div(prev.abs()) : null;
  const pct = (v: Decimal) => formatPercent(v, locale);

  const chart = [
    ...snaps
      .filter((s) => s.date < today)
      .map((s) => ({
        date: s.date,
        value: Number(cur === "ARS" ? s.ars : s.usd),
      })),
    { date: today, value: total.toNumber() },
  ];
  const parts = Object.entries(nw.byType)
    .map(([k, v]) => [k, pickCurrency(v, cur)] as const)
    .sort((a, b) => b[1].abs().comparedTo(a[1].abs()));
  // Borrowed money is a deduction and lent money an addition, both shown below the
  // assets rather than as asset classes.
  const compositionParts = parts.filter(
    ([k]) => k !== "debt" && k !== "receivable",
  );
  const debtPart = parts.find(([k]) => k === "debt")?.[1] ?? null;
  const receivablePart = parts.find(([k]) => k === "receivable")?.[1] ?? null;
  const currencies = Object.entries(nw.byCurrency)
    .map(([k, v]) => [k, pickCurrency(v, cur)] as const)
    .sort((a, b) => b[1].abs().comparedTo(a[1].abs()));
  const assets = parts
    .filter(([, v]) => v.gt(0))
    .reduce((s, [, v]) => s.plus(v), new Decimal(0));
  const share = (v: Decimal) =>
    assets.isZero() ? "" : pct(v.div(assets)).replace("+", "");
  const topCats = [...month_.byCategory.entries()]
    .map(([id, b]) => [id, (cur === "ARS" ? b.ars : b.usd).expense] as const)
    .filter(([, v]) => v.gt(0))
    .sort((a, b) => b[1].comparedTo(a[1]))
    .slice(0, 5);
  const catName = (id: string | null) => {
    const c = cats.find((x) => x.id === id);
    return c ? (locale === "es" ? c.nameEs : c.nameEn) : t("uncategorized");
  };
  const due = upcoming.filter(
    (o) => o.status === "upcoming" || o.status === "due",
  );
  const shortDay = (d: string) => shortDate(d, today, locale);

  const typeLabel = (k: string) =>
    k === "cash" || k === "debt" || k === "receivable" ? t(k) : ti(`type.${k}`);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 rounded-lg border p-0.5 text-sm">
            {(["ARS", "USD"] as const).map((c) => (
              <Link
                key={c}
                href={{
                  pathname: "/dashboard",
                  query: { cur: c.toLowerCase() },
                }}
                className={`rounded-md px-3 py-1 ${cur === c ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                {c}
              </Link>
            ))}
          </div>
          {/* Keyed by the render: new data starts a new instance, which starts
              counting its age from the moment it arrived. */}
          <RefreshDashboard key={renderedAt} updatedAt={renderedAt} />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <Suspense fallback={null}>
          <FxRates today={today} locale={locale} />
        </Suspense>
        <Suspense fallback={null}>
          <UsdtLiquidity userId={userId} today={today} locale={locale} />
        </Suspense>
        <Suspense fallback={null}>
          <CryptoPrices locale={locale} prefs={widgets} />
        </Suspense>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <section className="min-w-80 flex-1 rounded-xl border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{t("upcomingBills")}</h2>
            <Link href="/bills" className="text-sm underline">
              {t("allBills")}
            </Link>
          </div>
          {due.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noBills")}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {due.map((o) => {
                // Late, due today or due tomorrow: needs attention now.
                const days = daysBetween(today, o.dueDate);
                const alert =
                  days < 0
                    ? { label: t("overdue"), urgent: true }
                    : days === 0
                      ? { label: t("dueToday"), urgent: true }
                      : days === 1
                        ? { label: t("dueTomorrow"), urgent: false }
                        : null;
                return (
                  <li key={o.id} className="flex justify-between gap-3">
                    <span>
                      {alert && (
                        <span
                          title={alert.label}
                          aria-label={alert.label}
                          role="img"
                          className={`mr-1.5 inline-flex size-4 items-center justify-center rounded-full text-[11px] font-bold text-white ${alert.urgent ? "bg-red-600" : "bg-amber-500"}`}
                        >
                          !
                        </span>
                      )}
                      {o.name}{" "}
                      <span
                        className={
                          o.dueDate < today
                            ? "text-red-600 dark:text-red-400"
                            : "text-muted-foreground"
                        }
                      >
                        · {shortDay(o.dueDate)}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {(o.amount ?? o.expectedAmount)
                        ? money((o.amount ?? o.expectedAmount)!, o.currency)
                        : "—"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <Suspense fallback={null}>
          <FxMajors locale={locale} prefs={widgets} />
        </Suspense>
        <Suspense fallback={null}>
          <MarketPrices locale={locale} prefs={widgets} />
        </Suspense>
      </div>

      {/* items-start: the loans card keeps its own height instead of stretching to the chart */}
      <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* min-w-0 lets the chart shrink inside the grid column */}
        <section className="min-w-0 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm text-muted-foreground">
                {t("netWorth")} ({cur})
              </p>
              <p className="text-4xl font-bold tracking-tight">
                {money(total.toFixed())}
              </p>
              {change && (
                <p
                  className={`text-sm ${change.isNegative() ? "text-destructive" : "text-emerald-600"}`}
                >
                  {pct(change)} {t("vs30")}
                </p>
              )}
            </div>
            <RebuildHistory />
          </div>
          {chart.length > 1 ? (
            <NetWorthChart data={chart} currency={cur} locale={locale} />
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              {t("noHistory")}
            </p>
          )}
          {(nw.unconverted > 0 || nw.unpriced > 0) && (
            <p className="mt-2 text-sm text-amber-600">
              {nw.unconverted > 0 &&
                t("unconverted", { count: nw.unconverted })}{" "}
              {nw.unpriced > 0 && t("unpriced", { count: nw.unpriced })}
            </p>
          )}
        </section>

        <LoansSection
          loans={loans}
          locale={locale}
          today={today}
          className="lg:col-span-2"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">{t("composition")}</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {compositionParts.map(([k, v]) => (
              <li key={k} className="flex items-center justify-between gap-3">
                <span>{typeLabel(k)}</span>
                <span className="tabular-nums">
                  {money(v.toFixed())}
                  {v.gt(0) && (
                    <span className="ml-2 text-muted-foreground">
                      {share(v)}
                    </span>
                  )}
                </span>
              </li>
            ))}
            {receivablePart && !receivablePart.isZero() && (
              <li className="mt-1 flex items-center justify-between gap-3 border-t pt-2">
                <span>{t("receivable")}</span>
                <span className="tabular-nums">
                  {money(receivablePart.toFixed())}
                </span>
              </li>
            )}
            {debtPart && !debtPart.isZero() && (
              <li className="mt-1 flex items-center justify-between gap-3 border-t pt-2">
                <span>{t("debt")}</span>
                <span className="text-red-600 tabular-nums">
                  {money(debtPart.toFixed())}
                </span>
              </li>
            )}
            <li className="flex items-center justify-between gap-3 font-medium">
              <span>{t("netWorth")}</span>
              <span className="tabular-nums">{money(total.toFixed())}</span>
            </li>
          </ul>
          <h3 className="mt-4 mb-2 text-sm font-medium text-muted-foreground">
            {t("byCurrency")}
          </h3>
          <ul className="flex flex-col gap-1 text-sm">
            {currencies.map(([k, v]) => (
              <li key={k} className="flex justify-between">
                <span>{k}</span>
                <span className="tabular-nums">{money(v.toFixed())}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{t("thisMonth")}</h2>
            <Link href="/transactions/summary" className="text-sm underline">
              {t("details")}
            </Link>
          </div>
          <p className="text-sm text-muted-foreground">
            {t("expensesRegistered")}
          </p>
          <p className="text-3xl font-semibold tabular-nums">
            {money(flow.expense.toFixed())}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("billsPending", { count: pending.count })}
          </p>
          <p className="text-xl font-semibold tabular-nums">
            {money(pending.total.toFixed(), "ARS")}
          </p>
          <ul className="mt-4 flex flex-col gap-1 text-sm">
            {topCats.map(([id, v]) => (
              <li key={id ?? "none"} className="flex justify-between">
                <span>{catName(id)}</span>
                <span className="tabular-nums">{money(v.toFixed())}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {interest.length > 0 && (
        <section className="rounded-xl border bg-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{te("upcoming")}</h2>
            <Link href="/crypto/earn" className="text-sm underline">
              {te("manage")}
            </Link>
          </div>
          <ul className="flex flex-col gap-1 text-sm">
            {interest.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span>
                  {p.name}{" "}
                  <span className="text-muted-foreground">· {p.date}</span>
                </span>
                <span className="tabular-nums">
                  {new Intl.NumberFormat(locale, {
                    maximumFractionDigits: 8,
                  }).format(Number(p.estimate))}{" "}
                  {p.symbol}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
