import Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import { businessToday } from "@/lib/dates";
import { isAdjustable } from "@/lib/balance";
import { requireSession } from "@/server/auth";
import { accountBalances } from "@/server/services/balances";
import { listAccounts, listCurrencies } from "@/server/services/reference";
import { AccountsManager } from "./accounts-manager";

export default async function AccountsPage({
  params,
}: PageProps<"/[locale]/settings/accounts">) {
  const { locale } = await params;
  const session = await requireSession(locale);
  const t = await getTranslations("Accounts");
  const [accounts, currencies, balances] = await Promise.all([
    listAccounts(session.user.id),
    listCurrencies(),
    accountBalances(session.user.id, businessToday()),
  ]);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <AccountsManager
        // Only for accounts whose balance is just their movements: that is
        // what can be checked against the real one.
        accounts={accounts.map((a) => ({
          ...a,
          balance: isAdjustable(a.type)
            ? (balances.get(a.id) ?? new Decimal(0)).toFixed()
            : null,
        }))}
        currencies={currencies.map((c) => c.code)}
      />
    </div>
  );
}
