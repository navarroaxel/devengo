import { getTranslations } from "next-intl/server";
import { requireSession } from "@/server/auth";
import { listAccounts, listCurrencies } from "@/server/services/reference";
import { AccountsManager } from "./accounts-manager";

export default async function AccountsPage({
  params,
}: PageProps<"/[locale]/settings/accounts">) {
  const { locale } = await params;
  const session = await requireSession(locale);
  const t = await getTranslations("Accounts");
  const [accounts, currencies] = await Promise.all([
    listAccounts(session.user.id),
    listCurrencies(),
  ]);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <AccountsManager
        accounts={accounts}
        currencies={currencies.map((c) => c.code)}
      />
    </div>
  );
}
