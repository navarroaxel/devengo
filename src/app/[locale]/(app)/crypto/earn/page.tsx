import { getTranslations, setRequestLocale } from "next-intl/server";
import { CryptoNav } from "@/components/crypto-nav";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { listDeposits } from "@/server/services/earn";
import { listInstruments } from "@/server/services/investments";
import { listAccounts } from "@/server/services/reference";
import { EarnManager } from "./earn-manager";
import { LoyaltyCard } from "./loyalty-card";

export default async function EarnPage({
  params,
}: PageProps<"/[locale]/crypto/earn">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Earn");
  const [rows, accounts, instruments] = await Promise.all([
    listDeposits(userId),
    listAccounts(userId),
    listInstruments(userId),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <CryptoNav active="earn" />
      <p className="max-w-2xl text-sm text-muted-foreground">{t("intro")}</p>
      <LoyaltyCard
        userId={userId}
        stablecoinPeg={
          (session.user as { stablecoinPeg?: boolean }).stablecoinPeg
        }
      />
      <EarnManager
        locale={locale}
        today={businessToday()}
        accounts={accounts
          .filter((a) => a.isActive)
          .map((a) => ({ id: a.id, name: a.name }))}
        instruments={instruments
          .filter((i) => i.type === "crypto" || i.type === "stablecoin")
          .map((i) => ({ id: i.id, symbol: i.symbol }))}
        rows={rows.map(({ deposit: d, accountName, symbol }) => ({
          id: d.id,
          name: d.name,
          accountId: d.accountId,
          accountName,
          instrumentId: d.instrumentId,
          symbol,
          principal: d.principal,
          ratePct: d.ratePct,
          everyDays: d.everyDays,
          compound: d.compound,
          nextPayoutDate: d.nextPayoutDate,
          endDate: d.endDate,
          autoAccrue: d.autoAccrue,
          isActive: d.isActive,
        }))}
      />
    </div>
  );
}
