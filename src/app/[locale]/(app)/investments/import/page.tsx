import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvestmentsNav } from "@/components/investments-nav";
import { Link } from "@/i18n/navigation";
import { requireSession } from "@/server/auth";
import { listAccounts, listCurrencies } from "@/server/services/reference";
import { BrokerImportWizard } from "./broker-wizard";

export default async function BrokerImportPage({
  params,
}: PageProps<"/[locale]/investments/import">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Investments");
  const [accounts, currencies] = await Promise.all([
    listAccounts(session.user.id),
    listCurrencies(),
  ]);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <InvestmentsNav active="import" />
      <p className="text-sm text-muted-foreground">
        {t("importIntro")}{" "}
        <Link href="/settings/import" className="underline">
          {t("importHistoryLink")}
        </Link>
      </p>
      <BrokerImportWizard
        accounts={accounts
          .filter((a) => a.isActive)
          .map((a) => ({
            id: a.id,
            name: a.name,
            currency: a.currency,
            type: a.type,
          }))}
        currencies={currencies.map((c) => c.code)}
      />
    </div>
  );
}
