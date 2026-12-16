"use client";

import {
  Bitcoin,
  CalendarClock,
  LayoutDashboard,
  LineChart,
  MoreHorizontal,
  Receipt,
  Search,
  Settings,
  TrendingUp,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { CommandPalette } from "@/components/command-palette";
import { QuickAddMenu } from "@/components/quick-add-menu";
import { useShortcutLabel } from "@/lib/use-shortcut-label";
import { cn } from "@/lib/utils";

const MAIN_ITEMS = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/transactions", key: "transactions", icon: Receipt },
  { href: "/income", key: "income", icon: TrendingUp },
  { href: "/bills", key: "bills", icon: CalendarClock },
  { href: "/investments", key: "investments", icon: LineChart },
  { href: "/crypto", key: "crypto", icon: Bitcoin },
] as const;
const SETTINGS_ITEM = { href: "/settings", key: "settings", icon: Settings };
// Phones show four tabs plus a "more" menu so the bottom bar stays at five.
const TAB_KEYS = ["dashboard", "bills", "investments", "crypto"];
const TAB_ITEMS = MAIN_ITEMS.filter((i) => TAB_KEYS.includes(i.key));
const MORE_ITEMS = [
  ...MAIN_ITEMS.filter((i) => !TAB_KEYS.includes(i.key)),
  SETTINGS_ITEM,
];

// Layout mirrors resonara: sticky blurred top bar with pill navigation;
// on phones the nav moves to a bottom bar for one-handed quick entry.
export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const shortcut = useShortcutLabel();
  const moreRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreActive = MORE_ITEMS.some((i) => isActive(i.href));

  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: Event) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    // Escape inside the popup unmounts the focused link, so hand focus back.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMoreOpen(false);
      moreButtonRef.current?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [moreOpen]);

  // Cmd/Ctrl+K from anywhere in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur dark:bg-neutral-950/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <div className="flex items-center gap-x-5">
            <Link
              href="/dashboard"
              className="text-lg font-bold tracking-tight text-primary"
            >
              Devengo
            </Link>
            <nav
              aria-label={t("main")}
              className="hidden items-center gap-1 md:flex"
            >
              {MAIN_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-2 py-1.5 text-sm font-medium transition-colors lg:px-3",
                    isActive(item.href)
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  {t(item.key)}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t("search")}
              title={t("search")}
              className="inline-flex items-center gap-2 rounded-lg p-2 text-sm text-muted-foreground transition-colors hover:bg-accent md:border md:py-1.5 md:pr-2 md:pl-3"
            >
              <Search className="size-5 md:size-4" />
              <span className="hidden md:inline">{t("search")}</span>
              <kbd className="hidden rounded border px-1.5 text-xs md:inline">
                {shortcut}
              </kbd>
            </button>
            <Link
              href={SETTINGS_ITEM.href}
              aria-label={t(SETTINGS_ITEM.key)}
              title={t(SETTINGS_ITEM.key)}
              aria-current={isActive(SETTINGS_ITEM.href) ? "page" : undefined}
              className={cn(
                "hidden rounded-lg p-2 transition-colors md:inline-flex",
                isActive(SETTINGS_ITEM.href)
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent",
              )}
            >
              <Settings className="size-5" />
            </Link>
          </div>
        </div>
      </header>

      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 pb-[calc(9rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-10">
        {children}
      </main>

      <QuickAddMenu />

      <nav
        aria-label={t("main")}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/95 p-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] backdrop-blur md:hidden dark:bg-neutral-950/95"
      >
        {TAB_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive(item.href) ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-xs font-medium",
              isActive(item.href)
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground",
            )}
          >
            <item.icon className="size-4" />
            <span className="truncate">{t(item.key)}</span>
          </Link>
        ))}
        <div ref={moreRef} className="relative flex flex-1">
          <button
            ref={moreButtonRef}
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((o) => !o)}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-xs font-medium",
              moreActive || moreOpen
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground",
            )}
          >
            <MoreHorizontal className="size-4" />
            <span className="truncate">{t("more")}</span>
          </button>
          {moreOpen && (
            <div className="absolute right-0 bottom-full mb-2 w-48 rounded-xl border bg-background p-1 shadow-lg dark:bg-neutral-950">
              {MORE_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium",
                    isActive(item.href)
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-accent",
                  )}
                >
                  <item.icon className="size-4" />
                  {t(item.key)}
                </Link>
              ))}
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}
