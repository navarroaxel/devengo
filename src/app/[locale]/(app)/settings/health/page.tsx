import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import type { FindingKind } from "@/lib/integrity";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { HEALTH_WINDOW_DAYS, ledgerHealth } from "@/server/services/integrity";

const KINDS: FindingKind[] = [
  "cardPaymentAsExpense",
  "possibleDuplicate",
  "currencyMismatch",
];

export default async function HealthPage({
  params,
}: PageProps<"/[locale]/settings/health">) {
  const { locale } = await params;
  const session = await requireSession(locale);
  const t = await getTranslations("Health");
  const { findings, accounts } = await ledgerHealth(
    session.user.id,
    businessToday(),
  );
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">
        {t("intro", { days: HEALTH_WINDOW_DAYS })}
      </p>
      {findings.length === 0 && (
        <p data-testid="health-empty" className="text-sm">
          {t("empty")}
        </p>
      )}
      {KINDS.map((kind) => {
        const items = findings.filter((f) => f.kind === kind);
        if (items.length === 0) return null;
        return (
          <section
            key={kind}
            data-testid={`health-${kind}`}
            className="flex flex-col gap-2"
          >
            <h2 className="font-medium">{t(`${kind}.title`)}</h2>
            <p className="text-sm text-muted-foreground">{t(`${kind}.help`)}</p>
            <ul className="flex flex-col divide-y rounded-lg border text-sm">
              {items.map((f) => (
                <li
                  key={f.transactionIds.join("+")}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2"
                >
                  <span className="flex flex-col">
                    <span>
                      {f.date} · {f.description || "—"}
                    </span>
                    <span className="text-muted-foreground">
                      {accountName.get(f.accountId)}
                      {f.cardName &&
                        ` · ${t("paysCard", { card: f.cardName })}`}
                      {f.transactionIds.length > 1 &&
                        ` · ${t("involves", { count: f.transactionIds.length })}`}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="tabular-nums">
                      {formatMoney(f.amount, f.currency, locale)}
                    </span>
                    <Link
                      className="underline"
                      href={{
                        pathname: "/transactions",
                        // Empty from/to means all time; the day and account narrow it.
                        query: {
                          from: f.date,
                          to: f.date,
                          accountId: f.accountId,
                        },
                      }}
                    >
                      {t("openInMovements")}
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
