"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SeriesPoint } from "@/server/services/performance-series";

const KEYS = ["invested", "value", "benchmark"] as const;
type Key = (typeof KEYS)[number];

// The portfolio and the index get the two chart colours; what was put in is a
// quiet dashed reference, since the gap between the lines is the point.
const STYLE: Record<Key, { stroke: string; dash?: string; width: number }> = {
  invested: { stroke: "var(--muted-foreground)", dash: "4 4", width: 1.5 },
  value: { stroke: "var(--chart-1)", width: 2.5 },
  benchmark: { stroke: "var(--chart-3)", width: 2.5 },
};

/**
 * Net invested, portfolio value and the same money in the benchmark, month by
 * month. Values are display numbers; the money math is done on the server.
 */
export function ReturnChart({
  points,
  labels,
  title,
  locale,
}: {
  points: SeriesPoint[];
  labels: Record<Key, string>;
  /** Names the chart for assistive technology. */
  title: string;
  locale: string;
}) {
  const hasBenchmark = points.some((p) => p.benchmark !== null);
  const keys = KEYS.filter((k) => k !== "benchmark" || hasBenchmark);
  const compact = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "USD",
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    [locale],
  );
  const full = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }),
    [locale],
  );
  const day = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      }),
    [locale],
  );
  const d = (s: string) => day.format(new Date(`${s}T00:00:00Z`));

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {keys.map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-0.5 w-4"
              style={{
                background: STYLE[k].dash ? "transparent" : STYLE[k].stroke,
                borderTop: STYLE[k].dash
                  ? `2px dashed ${STYLE[k].stroke}`
                  : undefined,
              }}
            />
            {labels[k]}
          </li>
        ))}
      </ul>
      <div
        className="h-64 w-full"
        role="img"
        aria-label={`${title}: ${keys.map((k) => labels[k]).join(", ")}`}
      >
        <ResponsiveContainer>
          <LineChart
            data={points}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          >
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="date"
              tickFormatter={d}
              minTickGap={32}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              tickFormatter={(v: number) => compact.format(v)}
              width={64}
              // Not from zero: the gap between the lines is what to read.
              domain={["auto", "auto"]}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            />
            <Tooltip
              formatter={(v, k) => [
                full.format(Number(v)),
                labels[String(k) as Key] ?? String(k),
              ]}
              labelFormatter={(l) => d(String(l))}
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--foreground)",
              }}
              itemStyle={{ color: "var(--foreground)" }}
            />
            {keys.map((k) => (
              <Line
                key={k}
                type="linear"
                dataKey={k}
                stroke={STYLE[k].stroke}
                strokeWidth={STYLE[k].width}
                strokeDasharray={STYLE[k].dash}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
