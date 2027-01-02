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

/**
 * Page title of a section: the section's name on its main page, and the name
 * followed by the tab's on the others, so the title says where you are.
 */
export function SectionTitle({
  section,
  page,
}: {
  section: string;
  /** The active tab's label; omit on the section's main page. */
  page?: string;
}) {
  return (
    <h1 className="text-3xl font-bold tracking-tight">
      {page ? `${section} ${page}` : section}
    </h1>
  );
}
