import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireSession } from "@/server/auth";
import { listInstruments } from "@/server/services/investments";
import { listCurrencies } from "@/server/services/reference";
import { RefreshPrices } from "../../investments/refresh-prices";
import { InstrumentsManager } from "./instruments-manager";

export default async function InstrumentsPage({
  params,
}: PageProps<"/[locale]/settings/instruments">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Investments");
  const [instruments, currencies] = await Promise.all([
    listInstruments(session.user.id),
    listCurrencies(),
  ]);

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">
          {t("nav.instruments")}
        </h1>
        <RefreshPrices />
      </div>
      <InstrumentsManager
        locale={locale}
        currencies={currencies.map((c) => c.code)}
        instruments={instruments.map((i) => ({
          id: i.id,
          symbol: i.symbol,
          name: i.name,
          type: i.type,
          currency: i.currency,
          market: i.market,
          priceDivisor: i.priceDivisor,
          providerSymbols: i.providerSymbols,
          lastPrice: i.lastPrice,
        }))}
      />
    </div>
  );
}
