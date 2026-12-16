"use client";

import { useState } from "react";

export interface LotView {
  key: string;
  date: string;
  /** "Interest" label for in-kind interest units; a price otherwise. */
  price: string;
  quantity: string;
  gain: string | null;
  gainPct: string | null;
  gainUp: boolean | null;
  value: string;
}

export interface PaymentView {
  key: string;
  date: string;
  interest: string;
  amortization: string;
  total: string;
}

export interface PaymentLabels {
  title: string;
  next: string;
  date: string;
  interest: string;
  amortization: string;
  total: string;
  remaining: string;
  showAll: string;
  showFewer: string;
}

export interface LotLabels {
  expand: string;
  collapse: string;
  date: string;
  price: string;
  quantity: string;
  gain: string;
  value: string;
}

/**
 * A holdings row that expands to the purchases behind it (like Google
 * Finance). The cells are rendered on the server and passed in, so only the
 * toggle state lives on the client.
 */
export function HoldingRow({
  cells,
  lots,
  labels,
  columns,
  payments,
  paymentLabels,
  remainingTotal,
}: {
  cells: React.ReactNode;
  lots: LotView[];
  labels: LotLabels;
  /** Upcoming bond payments (empty for other assets). */
  payments: PaymentView[];
  paymentLabels: PaymentLabels;
  /** Sum of every payment still to come, formatted. */
  remainingTotal: string;
  /** Number of table columns, for the expanded row's colSpan. */
  columns: number;
}) {
  const [open, setOpen] = useState(false);
  const [allPayments, setAllPayments] = useState(false);
  const shownPayments = allPayments ? payments : payments.slice(0, 6);
  return (
    <>
      <tr
        className="group cursor-pointer border-b transition-colors even:bg-muted/40 hover:bg-muted/60 [&>td]:px-2"
        onClick={() => setOpen((o) => !o)}
      >
        <td className="w-6 py-1">
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? labels.collapse : labels.expand}
            className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
          >
            <span
              aria-hidden
              className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}
            >
              ▸
            </span>
          </button>
        </td>
        {cells}
      </tr>
      {open && (
        <tr className="border-b bg-muted/30">
          <td colSpan={columns} className="px-2 pt-1 pb-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-muted-foreground [&>th]:px-2 [&>th]:py-1 [&>th]:font-medium">
                  <th className="text-left">{labels.date}</th>
                  <th className="text-right">{labels.price}</th>
                  <th className="text-right">{labels.quantity}</th>
                  <th className="text-right">{labels.gain}</th>
                  <th className="text-right">{labels.value}</th>
                </tr>
              </thead>
              <tbody>
                {lots.map((l) => (
                  <tr key={l.key} className="border-t [&>td]:px-2 [&>td]:py-1">
                    <td>{l.date}</td>
                    <td className="text-right tabular-nums">{l.price}</td>
                    <td className="text-right tabular-nums">{l.quantity}</td>
                    <td
                      className={`text-right tabular-nums ${l.gainUp === null ? "" : l.gainUp ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
                    >
                      {l.gain ?? "—"}
                      {l.gainPct && <span className="ml-1">({l.gainPct})</span>}
                    </td>
                    <td className="text-right tabular-nums">{l.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {payments.length > 0 && (
              <div className="mt-3">
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 px-2">
                  <span className="text-xs font-medium">
                    {paymentLabels.title}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {paymentLabels.next}: {payments[0].date} ·{" "}
                    {paymentLabels.remaining}: {remainingTotal}
                  </span>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-muted-foreground [&>th]:px-2 [&>th]:py-1 [&>th]:font-medium">
                      <th className="text-left">{paymentLabels.date}</th>
                      <th className="text-right">{paymentLabels.interest}</th>
                      <th className="text-right">
                        {paymentLabels.amortization}
                      </th>
                      <th className="text-right">{paymentLabels.total}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownPayments.map((p) => (
                      <tr
                        key={p.key}
                        className="border-t [&>td]:px-2 [&>td]:py-1"
                      >
                        <td>{p.date}</td>
                        <td className="text-right tabular-nums">
                          {p.interest}
                        </td>
                        <td className="text-right tabular-nums">
                          {p.amortization}
                        </td>
                        <td className="text-right tabular-nums">{p.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {payments.length > 6 && (
                  <button
                    type="button"
                    className="mt-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setAllPayments((v) => !v)}
                  >
                    {allPayments
                      ? paymentLabels.showFewer
                      : paymentLabels.showAll}
                  </button>
                )}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
