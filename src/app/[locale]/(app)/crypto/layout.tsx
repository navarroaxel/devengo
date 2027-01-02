import { getTranslations, setRequestLocale } from "next-intl/server";
import { SectionHeader } from "@/components/section-header";

const TABS = [
  ["", "holdings"],
  ["/transactions", "transactions"],
  ["/earn", "earn"],
] as const;

// The header is here, not in each page, so it does not reload with the tabs.
export default async function CryptoLayout({
  children,
  params,
}: LayoutProps<"/[locale]/crypto">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Crypto");
  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        section={t("title")}
        basePath="/crypto"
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
