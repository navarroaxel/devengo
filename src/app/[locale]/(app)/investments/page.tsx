import { setRequestLocale } from "next-intl/server";
import { HoldingsView } from "@/components/holdings-view";
import { InvestmentsNav, InvestmentsTitle } from "@/components/investments-nav";
import { NexoLoyaltyIcon } from "@/components/nexo-loyalty-icon";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { getHoldings } from "@/server/services/investments";
import { getNexoLoyalty } from "@/server/services/nexo-loyalty";
import { RefreshPrices } from "./refresh-prices";

export default async function InvestmentsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/investments">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const list = (v: string | string[] | undefined) =>
    one(v)?.split(",").filter(Boolean) ?? [];
  const today = businessToday();
  const base =
    (session.user as { baseCurrency?: string }).baseCurrency ?? "ARS";
  const stablecoinPeg = (session.user as { stablecoinPeg?: boolean })
    .stablecoinPeg;
  const [result, nexo] = await Promise.all([
    getHoldings(session.user.id, today, base, { stablecoinPeg }),
    getNexoLoyalty(session.user.id, today, stablecoinPeg),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <InvestmentsTitle active="holdings" />
      <InvestmentsNav active="holdings" />

      <HoldingsView
        actions={<RefreshPrices />}
        accountBadges={
          // Without a full valuation the tier would be a guess: no badge.
          nexo?.status.complete
            ? { [nexo.accountId]: <NexoLoyaltyIcon status={nexo.status} /> }
            : {}
        }
        addTxnHref="/investments/transactions"
        result={result}
        locale={locale}
        today={today}
        filters={{
          query: one(sp.q) ?? "",
          types: list(sp.types),
          rents: list(sp.rents),
          accounts: list(sp.accounts),
        }}
      />
    </div>
  );
}
