"use client";

import {
  Bitcoin,
  CalendarClock,
  LayoutDashboard,
  LineChart,
  Receipt,
  Settings,
  TrendingUp,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { HeaderControls } from "@/components/header-controls";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { href: "/transactions", key: "transactions", icon: Receipt },
  { href: "/income", key: "income", icon: TrendingUp },
  { href: "/bills", key: "bills", icon: CalendarClock },
  { href: "/investments", key: "investments", icon: LineChart },
  { href: "/crypto", key: "crypto", icon: Bitcoin },
  { href: "/settings", key: "settings", icon: Settings },
] as const;

// Layout mirrors resonara: sticky blurred top bar with pill navigation;
// on phones the nav moves to a bottom bar for one-handed quick entry.
export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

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
              aria-label="Main"
              className="hidden items-center gap-1 md:flex"
            >
              {ITEMS.map((item) => (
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
          <HeaderControls />
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 pb-24 sm:px-6 md:pb-10">
        {children}
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/95 p-1 backdrop-blur md:hidden dark:bg-neutral-950/95"
      >
        {ITEMS.map((item) => (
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
      </nav>
    </div>
  );
}
