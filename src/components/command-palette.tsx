"use client";

import {
  CalendarClock,
  FileText,
  LineChart,
  Coins,
  Plus,
  Receipt,
  Search as SearchIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useRouter } from "@/i18n/navigation";
import { underlying } from "@/lib/investments/exposure";
import { formatMoney } from "@/lib/money";
import {
  groupRuns,
  matchesQuery,
  MIN_SEARCH_LENGTH,
  transactionHref,
} from "@/lib/search";
import { cn } from "@/lib/utils";
import { search } from "@/server/actions/search";
import type { SearchResults } from "@/server/services/search";

interface Item {
  id: string;
  group: string;
  label: string;
  hint?: string;
  href: string;
  icon: typeof Receipt;
  /** Result of an earlier query, kept on screen until the new one arrives. */
  stale?: boolean;
}

// Label keys live under the "Search" messages namespace.
const COMMANDS = [
  { key: "addTransaction", href: "/transactions?new=1", icon: Plus },
  {
    key: "addInvestment",
    href: "/investments/transactions?new=1",
    icon: LineChart,
  },
  {
    key: "addCryptoDeposit",
    href: "/crypto/transactions?new=deposit",
    icon: Coins,
  },
  { key: "dashboard", href: "/dashboard" },
  { key: "transactions", href: "/transactions" },
  { key: "summary", href: "/transactions/summary" },
  { key: "bills", href: "/bills" },
  { key: "manageBills", href: "/bills/manage" },
  { key: "income", href: "/income" },
  { key: "investments", href: "/investments" },
  { key: "cashflow", href: "/investments/cashflow" },
  { key: "performance", href: "/investments/performance" },
  { key: "exposure", href: "/investments/exposure" },
  { key: "distribution", href: "/investments/distribution" },
  { key: "crypto", href: "/crypto" },
  { key: "earn", href: "/crypto/earn" },
  { key: "settings", href: "/settings" },
  { key: "accounts", href: "/settings/accounts" },
  { key: "categories", href: "/settings/categories" },
  { key: "instruments", href: "/settings/instruments" },
  { key: "import", href: "/settings/import" },
] as const;

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[12%] translate-y-0 gap-0 p-0 sm:max-w-lg"
      >
        {/* Unmounted while closed, so every opening starts from a clean query. */}
        <PaletteBody onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody({ onDone }: { onDone: () => void }) {
  const t = useTranslations("Search");
  const locale = useLocale();
  const router = useRouter();
  const [query, setQuery] = useState("");
  // The highlight follows the item, not its position, so results arriving
  // (and shifting the list) do not move it to a different row.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [found, setFound] = useState<{ q: string; data: SearchResults } | null>(
    null,
  );
  const q = query.trim();
  const searching = q.length >= MIN_SEARCH_LENGTH;

  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    // Debounced: one server round trip per pause in typing.
    const timer = setTimeout(async () => {
      let data: SearchResults;
      try {
        data = await search(q);
      } catch {
        // Offline or a failed request: show the page commands only.
        data = { transactions: [], bills: [], instruments: [] };
      }
      if (!cancelled) setFound({ q, data });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, searching]);

  const loading = searching && found?.q !== q;
  // Keep the previous results (dimmed) while the next ones load: clearing them
  // on every keystroke made the list flash.
  const data = searching ? (found?.data ?? null) : null;

  const items = useMemo<Item[]>(() => {
    const commands: Item[] = COMMANDS.filter((c) =>
      matchesQuery(t(c.key), q),
    ).map((c) => ({
      id: `cmd-${c.key}`,
      group: c.key.startsWith("add") ? t("actions") : t("pages"),
      label: t(c.key),
      href: c.href,
      icon: ("icon" in c ? c.icon : FileText) as Item["icon"],
    }));
    if (!data) return commands;
    // While the next results load, keep only the old ones that still match
    // what is typed now: Enter must never land on a row the text excludes.
    const keep = (...text: string[]) =>
      !loading || matchesQuery(text.join(" "), q);
    const results: Item[] = [
      ...data.transactions
        .filter((r) => keep(r.description))
        .map((r) => ({
          id: `tx-${r.id}`,
          group: t("transactionsGroup"),
          label: r.description || "—",
          hint: `${r.date} · ${formatMoney(r.amount, r.currency, locale)}`,
          href: transactionHref(r.date, r.description),
          icon: Receipt,
          stale: loading,
        })),
      ...data.bills
        .filter((r) => keep(r.name))
        .map((r) => ({
          id: `bill-${r.id}`,
          group: t("billsGroup"),
          label: r.name,
          href: "/bills/manage",
          icon: CalendarClock,
          stale: loading,
        })),
      ...data.instruments
        .filter((r) => keep(r.symbol, r.name))
        .map((r) => ({
          id: `ins-${r.id}`,
          group: t("instrumentsGroup"),
          label: r.symbol,
          hint: r.name,
          // The asset page 404s without a position (and keys CEDEARs by their
          // underlying), so sold-out instruments go to their settings instead.
          href: r.held
            ? `/investments/asset?s=${encodeURIComponent(underlying(r.symbol))}`
            : "/settings/instruments",
          icon: LineChart,
          stale: loading,
        })),
    ];
    return [...results, ...commands];
  }, [data, q, loading, t, locale]);

  const foundAt = items.findIndex((i) => i.id === activeId);
  const current = foundAt >= 0 ? foundAt : 0;
  const currentId = items[current]?.id;
  // aria-activedescendant does not scroll: keep the highlight in view.
  useEffect(() => {
    if (currentId) {
      document.getElementById(currentId)?.scrollIntoView({ block: "nearest" });
    }
    // Also when the list changes: arriving results can push the highlighted
    // row out of view without its id changing.
  }, [currentId, items]);
  const go = (item: Item | undefined) => {
    if (!item) return;
    onDone();
    router.push(item.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = (current + step + items.length) % Math.max(items.length, 1);
      setActiveId(items[next]?.id ?? null);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      go(items[current]);
    }
  };

  return (
    <div onKeyDown={onKeyDown}>
      <DialogTitle className="sr-only">{t("title")}</DialogTitle>
      <div className="flex items-center gap-2 border-b px-3">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={currentId}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveId(null);
          }}
          placeholder={t("placeholder")}
          className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul
        id="palette-list"
        role="listbox"
        aria-label={t("title")}
        className="max-h-80 overflow-y-auto p-1"
      >
        {groupRuns(items).map((run, g) => (
          <li
            key={`${g}-${run.group}`}
            role="group"
            aria-labelledby={`palette-group-${g}`}
          >
            <p
              id={`palette-group-${g}`}
              className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground"
            >
              {run.group}
            </p>
            {run.items.map((item) => (
              <button
                key={item.id}
                type="button"
                id={item.id}
                role="option"
                aria-selected={item.id === currentId}
                tabIndex={-1}
                onMouseMove={() => setActiveId(item.id)}
                onClick={() => go(item)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm",
                  item.id === currentId && "bg-accent",
                  item.stale && "opacity-60",
                )}
              >
                <item.icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint && (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {item.hint}
                  </span>
                )}
              </button>
            ))}
          </li>
        ))}
        {items.length === 0 && !loading && (
          <li role="presentation" className="px-3 py-6 text-center text-sm">
            {t("empty")}
          </li>
        )}
        {loading && (
          <li
            role="presentation"
            className="px-3 py-2 text-xs text-muted-foreground"
          >
            {t("searching")}
          </li>
        )}
      </ul>
    </div>
  );
}
