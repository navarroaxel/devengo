import { getTranslations } from "next-intl/server";
import { SectionNav } from "@/components/section-nav";

const ITEMS = [
  ["", "holdings"],
  ["/exposure", "exposure"],
  ["/performance", "performance"],
  ["/distribution", "distribution"],
  ["/cashflow", "cashflow"],
  ["/transactions", "transactions"],
  ["/import", "import"],
] as const;

export async function InvestmentsNav({ active }: { active: string }) {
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
