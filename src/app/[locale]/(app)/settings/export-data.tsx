/* eslint-disable @next/next/no-html-link-for-pages -- file downloads, not pages */
import { getTranslations } from "next-intl/server";
import { EXPORT_TABLES } from "@/server/services/export";

export async function ExportData() {
  const t = await getTranslations("Settings");
  return (
    <div className="flex flex-col gap-2 text-sm">
      <a
        href="/api/export"
        className="w-fit rounded-md border px-3 py-1.5 font-medium hover:border-primary/40"
      >
        {t("exportJson")}
      </a>
      <div className="flex flex-wrap gap-2">
        {EXPORT_TABLES.map((n) => (
          <a
            key={n}
            href={`/api/export?table=${n}`}
            className="rounded-md border px-2 py-1 text-muted-foreground hover:text-foreground"
          >
            {n}.csv
          </a>
        ))}
      </div>
    </div>
  );
}
