import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import { committedByMonth } from "@/lib/installments";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { pendingInstallments } from "@/server/services/installments";

export default async function InstallmentsPage({
  params,
}: PageProps<"/[locale]/bills/installments">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Installments");
  const today = businessToday();
  const { plans, lastCharge } = await pendingInstallments(
    session.user.id,
    today,
  );
  const months = committedByMonth(plans);
  const currencies = [
    ...new Set(months.flatMap((m) => [...m.totals.keys()])),
  ].sort();

  const monthName = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const label = (month: string) =>
    monthName.format(new Date(`${month}-01T00:00:00Z`));
  const cell = "px-3 py-2 text-right tabular-nums";

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <Link href="/bills" className="text-sm underline">
          {t("back")}
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        {t("note")}
        {lastCharge && <> {t("lastCharge", { date: lastCharge })}</>}
      </p>
      {plans.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-medium">{t("byMonth")}</h2>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">
                      {t("month")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {t("count")}
                    </th>
                    {currencies.map((c) => (
                      <th key={c} className="px-3 py-2 text-right font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month} className="border-t odd:bg-muted/30">
                      <td className="px-3 py-2 first-letter:uppercase">
                        {label(m.month)}
                      </td>
                      <td className={cell}>{m.count}</td>
                      {currencies.map((c) => (
                        <td key={c} className={cell}>
                          {m.totals.has(c)
                            ? formatMoney(m.totals.get(c)!.toFixed(), c, locale)
                            : "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-medium">{t("purchases")}</h2>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">
                      {t("purchase")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium max-sm:hidden">
                      {t("charged")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {t("instalment")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      {t("remaining")}
                    </th>
                    <th className="px-3 py-2 text-right font-medium max-sm:hidden">
                      {t("ends")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {plans.map((p, i) => (
                    <tr key={i} className="border-t odd:bg-muted/30">
                      <td className="px-3 py-2">
                        {p.description}
                        <div className="text-xs text-muted-foreground">
                          {p.account}
                          {/* The "Charged" column is hidden on a phone. */}
                          <span className="sm:hidden">
                            {" "}
                            · {p.paid}/{p.total}
                          </span>
                        </div>
                      </td>
                      <td className={`${cell} max-sm:hidden`}>
                        {p.paid}/{p.total}
                      </td>
                      <td className={cell}>
                        {formatMoney(p.amount.toFixed(), p.currency, locale)}
                      </td>
                      <td className={cell}>
                        {formatMoney(
                          p.amount.mul(p.pending.length).toFixed(),
                          p.currency,
                          locale,
                        )}
                        <div className="text-xs text-muted-foreground">
                          {t("left", { count: p.pending.length })}
                          {/* The "Ends" column is hidden on a phone. */}
                          <span className="sm:hidden">
                            {" "}
                            · {label(p.pending[p.pending.length - 1])}
                          </span>
                        </div>
                      </td>
                      <td
                        className={`${cell} first-letter:uppercase max-sm:hidden`}
                      >
                        {label(p.pending[p.pending.length - 1])}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
