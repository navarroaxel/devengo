import { getTranslations, setRequestLocale } from "next-intl/server";
import { CryptoNav, CryptoTitle } from "@/components/crypto-nav";
import { PlatformFilter } from "@/components/platform-filter";
import { businessToday } from "@/lib/dates";
import { isNexoAccount } from "@/lib/nexo-loyalty";
import { uuidParam } from "@/lib/query-params";
import { requireSession } from "@/server/auth";
import { listDeposits } from "@/server/services/earn";
import { listInstruments } from "@/server/services/investments";
import { listAccounts } from "@/server/services/reference";
import { EarnManager } from "./earn-manager";
import { LoyaltyCard } from "./loyalty-card";

export default async function EarnPage({
  params,
  searchParams,
}: PageProps<"/[locale]/crypto/earn">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Earn");
  const sp = await searchParams;
  const [rows, accounts, instruments] = await Promise.all([
    listDeposits(userId),
    listAccounts(userId),
    listInstruments(userId),
  ]);

  // One option per platform that has deposits, the busiest first.
  const byAccount = new Map<string, { name: string; count: number }>();
  for (const { deposit: d, accountName } of rows) {
    const cur = byAccount.get(d.accountId);
    byAccount.set(d.accountId, {
      name: accountName,
      count: (cur?.count ?? 0) + 1,
    });
  }
  const platforms = [...byAccount]
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  // Ids that are not a platform of ours mean no filter, as in the dropdown.
  const asked = (Array.isArray(sp.accounts) ? sp.accounts[0] : sp.accounts)
    ?.split(",")
    .map(uuidParam)
    .filter((id): id is string => Boolean(id && byAccount.has(id)));
  const selected = asked ?? [];
  const shown = selected.length
    ? rows.filter((r) => selected.includes(r.deposit.accountId))
    : rows;
  const nexo = accounts.find((a) => isNexoAccount(a.name));

  return (
    <div className="flex flex-col gap-6">
      <CryptoTitle active="earn" />
      <CryptoNav active="earn" />
      <p className="max-w-2xl text-sm text-muted-foreground">{t("intro")}</p>
      {/* One row: the platform filter and, beside it, the Nexo tier. Empty
          (and hidden) when neither applies, so it leaves no gap. */}
      <div className="flex flex-wrap items-center gap-3 empty:hidden">
        {platforms.length > 1 && <PlatformFilter options={platforms} />}
        {/* The Nexo tier only matters when Nexo is in the view. */}
        {(!selected.length || (nexo && selected.includes(nexo.id))) && (
          <LoyaltyCard
            userId={userId}
            stablecoinPeg={
              (session.user as { stablecoinPeg?: boolean }).stablecoinPeg
            }
          />
        )}
      </div>
      <EarnManager
        defaultAccountId={selected.length === 1 ? selected[0] : undefined}
        locale={locale}
        today={businessToday()}
        accounts={accounts
          .filter((a) => a.isActive)
          .map((a) => ({ id: a.id, name: a.name }))}
        instruments={instruments
          .filter((i) => i.type === "crypto" || i.type === "stablecoin")
          .map((i) => ({ id: i.id, symbol: i.symbol }))}
        rows={shown.map(({ deposit: d, accountName, symbol }) => ({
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
