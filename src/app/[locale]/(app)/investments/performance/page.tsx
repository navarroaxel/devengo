import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvestmentsNav } from "@/components/investments-nav";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import type { PerformanceRow } from "@/lib/investments/performance";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { getPerformance } from "@/server/services/performance";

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

  const { rows, total } = await getPerformance(
    session.user.id,
    today,
    u.stablecoinPeg,
  );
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
    </tr>
  );

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <InvestmentsNav active="performance" />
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
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => line(r))}
              {line(total, true)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
