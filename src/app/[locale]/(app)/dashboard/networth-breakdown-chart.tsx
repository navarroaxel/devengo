"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BreakdownSeries } from "@/lib/networth-breakdown";

// One colour per part for the whole history. The last one is the neutral
// grey, which is where "other" lands when there are more parts than colours.
const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

type View = "byType" | "byCurrency";

/**
 * What the assets were made of over time, stacked, by asset class or by
 * currency. Values are display numbers; the money math is done on the server.
 */
export function NetWorthBreakdownChart({
  series,
  labels,
  viewLabels,
  title,
  currency,
  locale,
}: {
  series: Record<View, BreakdownSeries>;
  /** Display name of each key of both views. */
  labels: Record<string, string>;
  viewLabels: Record<View, string>;
  /** Names the chart for assistive technology. */
  title: string;
  currency: string;
  locale: string;
}) {
  const [view, setView] = useState<View>("byType");
  const { keys, points } = series[view];
  const name = (k: string) => labels[k] ?? k;

  const compact = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    [locale],
  );
  const full = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }),
    [locale, currency],
  );
  const day = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      }),
    [locale],
  );
  const d = (s: string) => day.format(new Date(`${s}T00:00:00Z`));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {keys.map((k, i) => (
            <li key={k} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2.5 rounded-sm"
                style={{ background: COLORS[i % COLORS.length] }}
              />
              {name(k)}
            </li>
          ))}
        </ul>
        <div className="flex gap-1 rounded-lg border p-0.5 text-sm">
          {(["byType", "byCurrency"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`rounded-md px-3 py-1 ${view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {viewLabels[v]}
            </button>
          ))}
        </div>
      </div>
      <div
        className="h-64 w-full"
        role="img"
        aria-label={`${title}, ${viewLabels[view]}: ${keys.map(name).join(", ")}`}
      >
        <ResponsiveContainer>
          <AreaChart
            data={points}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          >
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="date"
              tickFormatter={d}
              minTickGap={48}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              tickFormatter={(v: number) => compact.format(v)}
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            />
            <Tooltip
              formatter={(v, k) => [full.format(Number(v)), name(String(k))]}
              labelFormatter={(l) => d(String(l))}
              // Largest part on top, like the stack reads.
              itemSorter={(item) => -keys.indexOf(String(item.dataKey))}
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--foreground)",
              }}
              itemStyle={{ color: "var(--foreground)" }}
            />
            {keys.map((k, i) => (
              <Area
                key={k}
                type="monotone"
                dataKey={k}
                stackId="assets"
                // The card-coloured line keeps neighbouring bands apart.
                stroke="var(--card)"
                strokeWidth={1.5}
                fill={COLORS[i % COLORS.length]}
                fillOpacity={0.85}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
