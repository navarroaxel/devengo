import { getTranslations, setRequestLocale } from "next-intl/server";
import { SectionHeader } from "@/components/section-header";

const TABS = [
  ["", "holdings"],
  ["/exposure", "exposure"],
  ["/performance", "performance"],
  ["/distribution", "distribution"],
  ["/cashflow", "cashflow"],
  ["/transactions", "transactions"],
  ["/import", "import"],
] as const;

// The header is here, not in each page, so it does not reload with the tabs.
export default async function InvestmentsLayout({
  children,
  params,
}: LayoutProps<"/[locale]/investments">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Investments");
  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        section={t("title")}
        basePath="/investments"
        items={TABS.map(([path, key]) => ({
          key,
          path,
          label: t(`nav.${key}`),
        }))}
      />
      {children}
    </div>
  );
}
