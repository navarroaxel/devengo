"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

const ORDER = ["system", "light", "dark"] as const;
const ICON = { system: Monitor, light: Sun, dark: Moon };

// Compact language + theme controls for the header (same segmented style).
export function HeaderControls() {
  const t = useTranslations("Settings");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  // false on the server and first client render, true afterwards (no hydration mismatch).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const current = (mounted ? theme : "system") as (typeof ORDER)[number];
  const Icon = ICON[current] ?? Monitor;
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];

  return (
    <div className="flex items-center gap-2">
      <div className="flex overflow-hidden rounded-lg border text-xs font-medium">
        {routing.locales.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={l === locale}
            onClick={() => router.replace(pathname, { locale: l })}
            className={cn(
              "px-2 py-1 uppercase transition-colors",
              l === locale
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent",
            )}
          >
            {l}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setTheme(next)}
        aria-label={`${t("theme")}: ${t(`theme_${current}`)}`}
        title={t(`theme_${current}`)}
        className="rounded-lg border p-1.5 text-muted-foreground transition-colors hover:bg-accent"
      >
        <Icon className="size-4" />
      </button>
    </div>
  );
}
