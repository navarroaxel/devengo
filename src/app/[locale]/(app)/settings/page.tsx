import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { GitHubLink } from "@/components/github-link";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireSession } from "@/server/auth";
import { BaseCurrencyForm } from "./base-currency-form";
import { ExportData } from "./export-data";
import { IcsFeed } from "./ics-feed";
import { StablecoinPegForm } from "./stablecoin-peg-form";
import { getFeedSettings } from "@/server/services/user-settings";

export default async function SettingsPage({
  params,
}: PageProps<"/[locale]/settings">) {
  const { locale } = await params;
  const session = await requireSession(locale);
  const t = await getTranslations("Settings");
  const ti = await getTranslations("Investments");
  const { icsToken, stablecoinPeg } = await getFeedSettings(session.user.id);
  const base = (session.user as { baseCurrency?: string }).baseCurrency;

  return (
    <div className="flex max-w-md flex-col gap-8">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <nav className="flex gap-4 underline">
        <Link href="/settings/accounts">{t("accounts")}</Link>
        <Link href="/settings/categories">{t("categories")}</Link>
        <Link href="/settings/instruments">{ti("nav.instruments")}</Link>
        <Link href="/settings/import">{t("import")}</Link>
        <Link href="/settings/health">{t("health")}</Link>
      </nav>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("language")}</h2>
        <LocaleSwitcher />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("theme")}</h2>
        <ThemeToggle />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("baseCurrency")}</h2>
        <BaseCurrencyForm current={base ?? "ARS"} />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("stablecoinTitle")}</h2>
        <StablecoinPegForm current={stablecoinPeg} />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("exportTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("exportHelp")}</p>
        <ExportData />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("icsTitle")}</h2>
        <IcsFeed token={icsToken} />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("sourceTitle")}</h2>
        <GitHubLink />
      </section>
    </div>
  );
}
