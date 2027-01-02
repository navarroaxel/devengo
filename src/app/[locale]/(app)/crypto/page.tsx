import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { CryptoNav } from "@/components/crypto-nav";
import { HoldingsView } from "@/components/holdings-view";
import { NexoLoyaltyIcon } from "@/components/nexo-loyalty-icon";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { getHoldings, listInstruments } from "@/server/services/investments";
import { getNexoLoyalty } from "@/server/services/nexo-loyalty";
import { RefreshPrices } from "../investments/refresh-prices";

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
  // Old quick-add links pointed here before the transactions had their page.
  if (typeof sp.new === "string")
    return redirect({
      href: `/crypto/transactions?new=${encodeURIComponent(sp.new)}`,
      locale,
    });
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const list = (v: string | string[] | undefined) =>
    one(v)?.split(",").filter(Boolean) ?? [];
  const t = await getTranslations("Crypto");
  const today = businessToday();
  const u = session.user as { baseCurrency?: string; stablecoinPeg?: boolean };

  const [result, instruments, nexo] = await Promise.all([
    getHoldings(userId, today, u.baseCurrency ?? "ARS", {
      types: [...CRYPTO_TYPES],
      stablecoinPeg: u.stablecoinPeg,
    }),
    listInstruments(userId),
    // Its own query: the tier counts every instrument type, in USD.
    getNexoLoyalty(userId, today, u.stablecoinPeg),
  ]);
  const coins = instruments.filter((i) =>
    (CRYPTO_TYPES as readonly string[]).includes(i.type),
  );

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <CryptoNav active="holdings" />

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
        actions={<RefreshPrices />}
        addTxnHref="/crypto/transactions"
        accountBadges={
          // Without a full valuation the tier would be a guess: no badge.
          nexo?.status.complete
            ? { [nexo.accountId]: <NexoLoyaltyIcon status={nexo.status} /> }
            : {}
        }
        result={result}
        locale={locale}
        today={today}
        emptyKey="emptyCrypto"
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
