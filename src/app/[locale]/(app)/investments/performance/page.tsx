import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReturnChart } from "./return-chart";
import { InvestmentsNav } from "@/components/investments-nav";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import type { PerformanceRow } from "@/lib/investments/performance";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { shownReturnLog } from "@/lib/investments/xirr";
import {
  EMPTY_PORTFOLIO_RETURN,
  getPerformance,
  getPortfolioReturn,
  type ReturnLine,
} from "@/server/services/performance";

export default async function PerformancePage({
  params,
}: PageProps<"/[locale]/investments/performance">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Investments");
  const tp = await getTranslations("Performance");
  const today = businessToday();
  const u = session.user as { stablecoinPeg?: boolean };

  const [{ rows, total }, portfolio] = await Promise.all([
    getPerformance(session.user.id, today, u.stablecoinPeg),
    // An extra view: if it fails the positions table still renders.
    getPortfolioReturn(session.user.id, today, u.stablecoinPeg).catch((e) => {
      console.error("portfolio return failed:", (e as Error).message);
      return EMPTY_PORTFOLIO_RETURN;
    }),
  ]);
  const money = (v: { toString(): string }) =>
    formatMoney(v.toString(), "USD", locale);
  const pct = (v: PerformanceRow["pct"]) =>
    v
      ? `${v.gte(0) ? "+" : ""}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v.toNumber())} %`
      : "—";
  const tone = (v: { gte(n: number): boolean }) =>
    v.gte(0)
      ? "text-green-600 dark:text-green-400"
      : "text-red-600 dark:text-red-400";

  const cell = "px-3 py-2 text-right tabular-nums";

  const signedPct = (v: number, digits = 1) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: digits,
      signDisplay: "exceptZero",
    }).format(v);
  const colour = (v: number) =>
    v >= 0
      ? "text-green-600 dark:text-green-400"
      : "text-red-600 dark:text-red-400";
  // Under a year both figures are the period's return, so they stay comparable.
  const shown = (l: ReturnLine, rate: number | null, days = l.days) =>
    rate === null ? null : shownReturnLog(rate, days);
  const rateCell = (
    l: ReturnLine,
    rate: number | null,
    tint = true,
    days = l.days,
  ) => {
    const r = shown(l, rate, days);
    return (
      <td className={`${cell} ${r && tint ? colour(r.value) : ""}`}>
        {r ? signedPct(r.value) : "—"}
        {r && !r.annualized && (
          <>
            <span aria-hidden>*</span>
            <span className="sr-only"> {tp("periodReturnSr")}</span>
          </>
        )}
      </td>
    );
  };
  const versus = (l: ReturnLine) => {
    const a = shown(l, l.rate);
    const b = shown(l, l.benchmarkRate);
    if (!a || !b) return <td className={cell}>—</td>;
    const diff = a.value - b.value;
    return (
      <td className={`${cell} ${colour(diff)}`}>
        {tp("points", {
          n: new Intl.NumberFormat(locale, {
            maximumFractionDigits: 1,
            signDisplay: "exceptZero",
          }).format(diff * 100),
        })}
      </td>
    );
  };
  const returnLine = (l: ReturnLine, bold = false, side = false) => (
    <tr
      key={l.key}
      className={`border-t odd:bg-muted/30 ${bold ? "font-semibold" : ""}`}
    >
      <td className="px-3 py-2">
        {bold ? tp("total") : side ? tp(`side.${l.key}`) : l.name}
      </td>
      <td className={cell}>{money(l.netInvested.toFixed(2))}</td>
      <td className={cell}>{money(l.value.toFixed(2))}</td>
      <td className={`${cell} ${tone(l.gain)}`}>{money(l.gain.toFixed(2))}</td>
      {rateCell(l, l.rate)}
      {rateCell(l, l.benchmarkRate, false)}
      {versus(l)}
    </tr>
  );
  const lines = [
    portfolio.total,
    ...portfolio.accounts,
    ...portfolio.sides,
  ].filter((l): l is ReturnLine => l !== null);
  const anyPartial = lines.some((l) => l.days < 365);
  const anyNoBenchmark = lines.some((l) => l.benchmarkRate === null);
  const maturity = portfolio.maturity;
  const anyPartialAll = anyPartial || (maturity ? maturity.days < 365 : false);
  const anyIncomplete = lines.some((l) => l.incomplete);
  const annualOf = new Map(portfolio.assets.map((l) => [l.key, l]));
  const anyPartialAsset = rows.some((r) => {
    const l = annualOf.get(r.key);
    return l ? l.rate !== null && l.days < 365 : false;
  });
  const annualCell = (r: PerformanceRow) => {
    const l = annualOf.get(r.key);
    return l ? rateCell(l, l.rate) : <td className={cell}>—</td>;
  };
  const line = (r: PerformanceRow, bold = false) => (
    <tr
      key={r.key}
      className={`border-t odd:bg-muted/30 ${bold ? "font-semibold" : ""}`}
    >
      <td className="px-3 py-2">
        {bold ? (
          tp("total")
        ) : (
          <>
            <Link
              href={`/investments/asset?s=${encodeURIComponent(r.key)}`}
              className="font-semibold hover:underline"
            >
              {r.key}
            </Link>{" "}
            <span className="text-sm text-muted-foreground">{r.name}</span>
          </>
        )}
      </td>
      <td className={cell}>{money(r.invested)}</td>
      <td className={cell}>{money(r.value)}</td>
      <td className={cell}>{r.income.isZero() ? "—" : money(r.income)}</td>
      <td className={`${cell} ${tone(r.gain)}`}>{money(r.gain)}</td>
      <td className={`${cell} ${r.pct ? tone(r.pct) : ""}`}>{pct(r.pct)}</td>
      {/* The total's annual return is the "Total" row of the table above. */}
      {bold ? <td className={cell} /> : annualCell(r)}
    </tr>
  );

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <InvestmentsNav active="performance" />
      {(portfolio.total || portfolio.excluded > 0) && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{tp("portfolioTitle")}</h2>
          <p className="text-sm text-muted-foreground">{tp("portfolioNote")}</p>
          {portfolio.total && (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">
                      {tp("account")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {tp("netInvested")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {tp("value")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {tp("gain")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {tp("annualReturn")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {tp("benchmark")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {tp("versus")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {portfolio.accounts.length > 1 &&
                    portfolio.accounts.map((l) => returnLine(l))}
                  {portfolio.sides.map((l) => returnLine(l, false, true))}
                  {portfolio.maturity &&
                    returnLine(portfolio.maturity, false, true)}
                  {returnLine(portfolio.total, true)}
                </tbody>
              </table>
            </div>
          )}
          {(anyPartialAll ||
            maturity ||
            anyNoBenchmark ||
            anyIncomplete ||
            portfolio.excluded > 0) && (
            <p className="text-xs text-muted-foreground">
              {anyPartialAll && <>* {tp("partialYear")} </>}
              {maturity && <>{tp("maturityNote")} </>}
              {anyNoBenchmark && <>{tp("noBenchmark")} </>}
              {anyIncomplete && <>{tp("incompleteFlows")} </>}
              {portfolio.excluded > 0 &&
                tp("excluded", { count: portfolio.excluded })}
            </p>
          )}
        </section>
      )}
      {portfolio.series && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{tp("chartTitle")}</h2>
          <div className="rounded-xl border bg-card p-4">
            <ReturnChart
              scopes={{
                all: portfolio.series.all ?? undefined,
                variable: portfolio.series.variable ?? undefined,
                fixed: portfolio.series.fixed ?? undefined,
              }}
              scopeLabels={{
                all: tp("scopeAll"),
                variable: tp("side.variable"),
                fixed: tp("side.fixed"),
              }}
              note={tp("chartNote")}
              approximateNote={tp("chartApproximate")}
              labels={{
                invested: tp("seriesInvested"),
                value: tp("seriesValue"),
                benchmark: tp("seriesBenchmark"),
              }}
              title={tp("chartTitle")}
              locale={locale}
            />
          </div>
        </section>
      )}
      {portfolio.total && rows.length > 0 && (
        <h2 className="text-lg font-medium">{tp("positionsTitle")}</h2>
      )}
      <p className="text-sm text-muted-foreground">{tp("note")}</p>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{tp("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">
                  {tp("asset")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {tp("invested")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {tp("value")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {tp("income")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {tp("gain")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {tp("return")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {tp("annual")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => line(r))}
              {line(total, true)}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && portfolio.assets.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {tp("annualNote")}
          {anyPartialAsset && <> * {tp("partialYear")}</>}
        </p>
      )}
    </div>
  );
}
