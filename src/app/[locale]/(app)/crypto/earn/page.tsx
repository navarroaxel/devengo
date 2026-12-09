import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { listDeposits } from "@/server/services/earn";
import { listInstruments } from "@/server/services/investments";
import { listAccounts } from "@/server/services/reference";
import { EarnManager } from "./earn-manager";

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <Link href="/crypto" className="text-sm underline">
          {t("back")}
        </Link>
      </div>
      <p className="max-w-2xl text-sm text-muted-foreground">{t("intro")}</p>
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
