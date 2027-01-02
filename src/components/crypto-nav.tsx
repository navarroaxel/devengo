import { getTranslations } from "next-intl/server";
import { SectionNav, SectionTitle } from "@/components/section-nav";

const ITEMS = [
  ["", "holdings"],
  ["/transactions", "transactions"],
  ["/earn", "earn"],
] as const;

export async function CryptoTitle({
  active,
}: {
  active: (typeof ITEMS)[number][1];
}) {
  const t = await getTranslations("Crypto");
  return (
    <SectionTitle
      section={t("title")}
      page={active === "holdings" ? undefined : t(`nav.${active}`)}
    />
  );
}

export async function CryptoNav({
  active,
}: {
  active: (typeof ITEMS)[number][1];
}) {
  const t = await getTranslations("Crypto");
  return (
    <SectionNav
      active={active}
      items={ITEMS.map(([path, key]) => ({
        key,
        href: `/crypto${path}`,
        label: t(`nav.${key}`),
      }))}
    />
  );
}
