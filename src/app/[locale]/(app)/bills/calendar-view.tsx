"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import type { Item } from "./occurrence-list";
import { PayDialog, type PayAccount, type PayTarget } from "./pay-dialog";

type CalItem = Omit<Item, "group">;

const shiftMonth = (month: string, delta: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export function CalendarView({
  month,
  today,
  occurrences,
  accounts,
}: {
  month: string;
  today: string;
  occurrences: CalItem[];
  accounts: PayAccount[];
}) {
  const t = useTranslations("Bills");
  const [target, setTarget] = useState<PayTarget | null>(null);
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Monday-first grid.
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const label = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((d) =>
    new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2024, 0, d))),
  );

  return (
    <>
      <div className="flex items-center justify-between">
        <Link
          href={`/bills?view=calendar&month=${shiftMonth(month, -1)}`}
          aria-label={t("prevMonth")}
        >
          ←
        </Link>
        <h2 className="font-medium capitalize">{label}</h2>
        <Link
          href={`/bills?view=calendar&month=${shiftMonth(month, 1)}`}
          aria-label={t("nextMonth")}
        >
          →
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border bg-border text-xs">
        {weekdays.map((w) => (
          <div key={w} className="bg-muted p-1 text-center font-medium">
            {w}
          </div>
        ))}
        {cells.map((day, idx) => {
          const date = day ? `${month}-${String(day).padStart(2, "0")}` : null;
          const items = date
            ? occurrences.filter((o) => o.dueDate === date)
            : [];
          return (
            <div
              key={idx}
              className={`min-h-20 bg-background p-1 ${date === today ? "ring-2 ring-primary ring-inset" : ""}`}
            >
              {day && <div className="text-muted-foreground">{day}</div>}
              {items.map((o) => {
                const finished = o.status === "paid" || o.status === "skipped";
                const overdue = !finished && o.dueDate < today;
                return (
                  <button
                    key={o.id}
                    type="button"
                    disabled={finished}
                    onClick={() => setTarget(o)}
                    className={`mt-0.5 block w-full truncate rounded px-1 text-left ${
                      finished
                        ? "bg-muted text-muted-foreground line-through"
                        : overdue
                          ? "bg-destructive/15 text-destructive"
                          : "bg-primary/10"
                    }`}
                  >
                    {o.name}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      <PayDialog
        target={target}
        accounts={accounts}
        onClose={() => setTarget(null)}
      />
    </>
  );
}
