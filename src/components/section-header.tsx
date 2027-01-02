"use client";

import { SectionNav, SectionTitle } from "@/components/section-nav";
import { usePathname } from "@/i18n/navigation";

export interface SectionHeaderItem {
  key: string;
  /** Path after the section's base ("" for its main page). */
  path: string;
  label: string;
}

/**
 * Title and tabs of a section. It lives in the section's layout, so it stays
 * mounted while the tabs change: the active tab and the title follow the URL
 * at once and only the page below loads. Pages that are not a tab (an asset's
 * detail) get no header.
 */
export function SectionHeader({
  section,
  basePath,
  items,
}: {
  section: string;
  basePath: string;
  items: SectionHeaderItem[];
}) {
  const pathname = usePathname().replace(/\/$/, "");
  const active = items.find((i) => pathname === basePath + i.path);
  if (!active) return null;
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle
        section={section}
        page={active.path === "" ? undefined : active.label}
      />
      <SectionNav
        active={active.key}
        items={items.map((i) => ({
          key: i.key,
          href: basePath + i.path,
          label: i.label,
        }))}
      />
    </div>
  );
}
