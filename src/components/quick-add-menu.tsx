"use client";

import { Coins, LineChart, Plus, Receipt, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

interface Target {
  key: "quickAddTransaction" | "quickAddInvestment" | "quickAddDeposit";
  href: string;
  icon: LucideIcon;
}

const TRANSACTION: Target = {
  key: "quickAddTransaction",
  href: "/transactions?new=1",
  icon: Receipt,
};
const INVESTMENT: Target = {
  key: "quickAddInvestment",
  href: "/investments/transactions?new=1",
  icon: LineChart,
};
const DEPOSIT: Target = {
  key: "quickAddDeposit",
  href: "/crypto/transactions?new=deposit",
  icon: Coins,
};

// Where the intent is obvious the button goes straight to that form and says
// so in its label; everywhere else it is a round "+" that opens a menu.
function directTarget(pathname: string): Target | null {
  const inside = (p: string) => pathname === p || pathname.startsWith(p + "/");
  if (inside("/transactions")) return TRANSACTION;
  if (inside("/investments")) return INVESTMENT;
  // /crypto/earn has its own deposits, so it keeps the menu.
  if (pathname === "/crypto" || pathname === "/crypto/transactions")
    return DEPOSIT;
  return null;
}

const BUTTON =
  "flex h-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg active:scale-95";

export function QuickAddMenu() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const router = useRouter();
  const direct = directTarget(pathname);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    // Escape inside the menu unmounts the focused link, so hand focus back.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex flex-col-reverse items-end gap-2 md:hidden"
    >
      {direct ? (
        <Link
          href={direct.href}
          // Already on the list: keep its filters and just open the form, so
          // cancelling it leaves the same view. The query is read on click
          // because it only exists in the browser.
          onClick={(e) => {
            const [here, target] = direct.href.split("?");
            if (pathname !== here) return;
            // Ctrl/Cmd/Shift-click and middle click open a tab or window:
            // leave those to the link.
            if (
              e.button !== 0 ||
              e.metaKey ||
              e.ctrlKey ||
              e.shiftKey ||
              e.altKey
            )
              return;
            e.preventDefault();
            const q = new URLSearchParams(window.location.search);
            for (const [k, v] of new URLSearchParams(target)) q.set(k, v);
            router.push(`${here}?${q.toString()}`);
          }}
          aria-label={t(direct.key)}
          className={cn(BUTTON, "gap-2 pr-5 pl-4 text-sm font-medium")}
        >
          <Plus className="size-5" />
          {t(direct.key)}
        </Link>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-label={t("quickAdd")}
          title={t("quickAdd")}
          onClick={() => setOpen((o) => !o)}
          className={cn(BUTTON, "w-14")}
        >
          <Plus
            className={cn("size-6 transition-transform", open && "rotate-45")}
          />
        </button>
      )}
      {!direct && open && (
        <div className="w-56 rounded-xl border bg-background p-1 shadow-lg dark:bg-neutral-950">
          {[TRANSACTION, INVESTMENT, DEPOSIT].map((o) => (
            <Link
              key={o.key}
              href={o.href}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
            >
              <o.icon className="size-4" />
              {t(o.key)}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
