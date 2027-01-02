import { Link } from "@/i18n/navigation";

export interface SectionNavItem {
  key: string;
  href: string;
  label: string;
}

/** Tabs that switch between the pages of one section (investments, crypto). */
export function SectionNav({
  items,
  active,
}: {
  items: SectionNavItem[];
  active: string;
}) {
  return (
    <nav className="flex flex-wrap gap-1">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          aria-current={active === i.key ? "page" : undefined}
          className={`rounded-md px-3 py-1.5 text-sm ${active === i.key ? "bg-accent font-medium" : "text-muted-foreground"}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
