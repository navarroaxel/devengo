import { getTranslations, setRequestLocale } from "next-intl/server";
import { HoldingsView } from "@/components/holdings-view";
import { InvestmentsNav } from "@/components/investments-nav";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { getHoldings } from "@/server/services/investments";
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
  const t = await getTranslations("Investments");
  const today = businessToday();
  const base =
    (session.user as { baseCurrency?: string }).baseCurrency ?? "ARS";
  const result = await getHoldings(session.user.id, today, base, {
    stablecoinPeg: (session.user as { stablecoinPeg?: boolean }).stablecoinPeg,
  });

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <InvestmentsNav active="holdings" />

      <HoldingsView
        actions={<RefreshPrices />}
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
