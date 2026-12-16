"use client";

import { LineChart, Plus, Receipt } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

// Phone-only floating button. It opens a two-option menu instead of going
// straight to one form: both kinds of entry are used a lot on a phone.
const OPTIONS = [
  { key: "quickAddTransaction", href: "/transactions?new=1", icon: Receipt },
  {
    key: "quickAddInvestment",
    href: "/investments/transactions?new=1",
    icon: LineChart,
  },
] as const;

export function QuickAddMenu() {
  const t = useTranslations("Nav");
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
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-label={t("quickAdd")}
        title={t("quickAdd")}
        onClick={() => setOpen((o) => !o)}
        className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg active:scale-95"
      >
        <Plus
          className={cn("size-6 transition-transform", open && "rotate-45")}
        />
      </button>
      {open && (
        <div className="w-56 rounded-xl border bg-background p-1 shadow-lg dark:bg-neutral-950">
          {OPTIONS.map((o) => (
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
