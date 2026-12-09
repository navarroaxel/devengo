"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface MonthBar {
  label: string;
  interest: number;
  amortization: number;
  earn: number;
}

// Validated categorical slots 1-3 (light / dark steps of the same hues).
const COLORS = `
.viz-cash{--s1:#257de0;--s2:#f47230;--s3:#00b894}
.dark .viz-cash{--s1:#338ced;--s2:#e76624;--s3:#00a888}
`;

const SERIES = [
  ["interest", "--s1"],
  ["amortization", "--s2"],
  ["earn", "--s3"],
] as const;

export function CashflowChart({
  data,
  currency,
  locale,
  labels,
}: {
  data: MonthBar[];
  currency: string;
  locale: string;
  labels: { interest: string; amortization: string; earn: string };
}) {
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
  // A legend entry only when that kind appears in the data.
  const present = SERIES.filter(([k]) => data.some((d) => d[k] > 0));
  const top = present.at(-1)?.[0];

  return (
    <div className="viz-cash">
      <style>{COLORS}</style>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {present.map(([k, v]) => (
          <li key={k} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-sm"
              style={{ background: `var(${v})` }}
            />
            {labels[k]}
          </li>
        ))}
      </ul>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0 }}>
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeOpacity={0.6}
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              fontSize={11}
              stroke="var(--muted-foreground)"
            />
            <YAxis
              tickFormatter={(v) => compact.format(v)}
              tickLine={false}
              axisLine={false}
              width={52}
              fontSize={11}
              stroke="var(--muted-foreground)"
            />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.4 }}
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--popover-foreground)",
              }}
              itemStyle={{ color: "var(--popover-foreground)" }}
              formatter={(v, n) => [
                full.format(Number(v)),
                labels[n as keyof typeof labels],
              ]}
            />
            {present.map(([k, v]) => (
              <Bar
                key={k}
                dataKey={k}
                stackId="cash"
                isAnimationActive={false}
                radius={k === top ? [4, 4, 0, 0] : 0}
              >
                {data.map((d) => (
                  // 2px surface gap between stacked segments.
                  <Cell
                    key={d.label}
                    fill={`var(${v})`}
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
