import { getTranslations, setRequestLocale } from "next-intl/server";
import { HoldingsView } from "@/components/holdings-view";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import {
  getHoldings,
  listInstruments,
  listInvestmentTxns,
} from "@/server/services/investments";
import { listAccounts } from "@/server/services/reference";
import { RefreshPrices } from "../investments/refresh-prices";
import { InvestmentTxnsClient } from "../investments/transactions/txns-client";

const CRYPTO_TYPES = ["crypto", "stablecoin"] as const;

export default async function CryptoPage({
  params,
  searchParams,
}: PageProps<"/[locale]/crypto">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const list = (v: string | string[] | undefined) =>
    one(v)?.split(",").filter(Boolean) ?? [];
  const t = await getTranslations("Crypto");
  const today = businessToday();
  const u = session.user as { baseCurrency?: string; stablecoinPeg?: boolean };

  const [result, rows, accounts, instruments] = await Promise.all([
    getHoldings(userId, today, u.baseCurrency ?? "ARS", {
      types: [...CRYPTO_TYPES],
      stablecoinPeg: u.stablecoinPeg,
    }),
    listInvestmentTxns(userId, { instrumentTypes: [...CRYPTO_TYPES] }),
    listAccounts(userId),
    listInstruments(userId),
  ]);
  const coins = instruments.filter((i) =>
    (CRYPTO_TYPES as readonly string[]).includes(i.type),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <div className="flex items-center gap-3">
          <Link href="/crypto/earn" className="text-sm underline">
            {t("earnLink")}
          </Link>
          <RefreshPrices />
        </div>
      </div>

      {coins.length === 0 && (
        <p className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
          {t("setup")}{" "}
          <Link
            href="/investments/instruments"
            className="font-medium underline"
          >
            {t("setupLink")}
          </Link>
        </p>
      )}

      <HoldingsView
        result={result}
        locale={locale}
        today={today}
        emptyKey="emptyCrypto"
        filters={{
          query: one(sp.q) ?? "",
          types: list(sp.types),
          rents: list(sp.rents),
        }}
      />

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">{t("movements")}</h2>
        <InvestmentTxnsClient
          newFlag={one(sp.new)}
          locale={locale}
          rows={rows}
          accounts={accounts
            .filter((a) => a.isActive)
            .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
          instruments={coins.map((i) => ({
            id: i.id,
            symbol: i.symbol,
            name: i.name,
            currency: i.currency,
            priceDivisor: i.priceDivisor,
          }))}
        />
      </section>
    </div>
  );
}
