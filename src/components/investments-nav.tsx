import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export async function InvestmentsNav({ active }: { active: string }) {
  const t = await getTranslations("Investments");
  const items = [
    ["", "holdings"],
    ["/exposure", "exposure"],
    ["/performance", "performance"],
    ["/distribution", "distribution"],
    ["/cashflow", "cashflow"],
    ["/transactions", "transactions"],
    ["/import", "import"],
  ] as const;
  return (
    <nav className="flex flex-wrap gap-1">
      {items.map(([path, key]) => (
        <Link
          key={key}
          href={`/investments${path}`}
          className={`rounded-md px-3 py-1.5 text-sm ${active === key ? "bg-accent font-medium" : "text-muted-foreground"}`}
        >
          {t(`nav.${key}`)}
        </Link>
      ))}
    </nav>
  );
}
