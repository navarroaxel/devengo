import { getTranslations } from "next-intl/server";
import { SectionNav, SectionTitle } from "@/components/section-nav";

const ITEMS = [
  ["", "holdings"],
  ["/exposure", "exposure"],
  ["/performance", "performance"],
  ["/distribution", "distribution"],
  ["/cashflow", "cashflow"],
  ["/transactions", "transactions"],
  ["/import", "import"],
] as const;

type Page = (typeof ITEMS)[number][1];

export async function InvestmentsTitle({ active }: { active: Page }) {
  const t = await getTranslations("Investments");
  return (
    <SectionTitle
      section={t("title")}
      page={active === "holdings" ? undefined : t(`nav.${active}`)}
    />
  );
}

export async function InvestmentsNav({ active }: { active: Page }) {
  const t = await getTranslations("Investments");
  return (
    <SectionNav
      active={active}
      items={ITEMS.map(([path, key]) => ({
        key,
        href: `/investments${path}`,
        label: t(`nav.${key}`),
      }))}
    />
  );
}
