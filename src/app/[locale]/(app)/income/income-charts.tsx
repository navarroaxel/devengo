"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface IncomePoint {
  label: string;
  salary: number;
  billing: number;
  projected: boolean;
}

export interface CapitalPoint {
  label: string;
  capital: number;
}

// Validated categorical slots 1-2 (light / dark steps of the same hues).
const COLORS = `
.viz-income{--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600}
.dark .viz-income{--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05}
`;

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
};

export function IncomeCharts({
  income,
  capital,
  variableNow,
  stableNow,
  currency,
  locale,
  labels,
}: {
  income: IncomePoint[];
  capital: CapitalPoint[];
  variableNow: number;
  stableNow: number;
  currency: string;
  locale: string;
  labels: {
    salary: string;
    billing: string;
    projected: string;
    incomeTitle: string;
    capitalTitle: string;
    capital: string;
    variable: string;
    stable: string;
  };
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
  const lastIncome = income.findIndex((p) => p.projected);
  const split = lastIncome < 0 ? income.length : lastIncome;

  return (
    <div className="viz-income flex flex-col gap-4">
      <style>{COLORS}</style>

      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-1 font-semibold">{labels.incomeTitle}</h2>
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {(
            [
              ["--s1", labels.salary],
              ["--s2", labels.billing],
            ] as const
          ).map(([v, name]) => (
            <li key={v} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block size-2.5 rounded-sm"
                style={{ background: `var(${v})` }}
              />
              {name}
            </li>
          ))}
          <li className="flex items-center gap-1.5 text-muted-foreground">
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-sm border border-dashed border-foreground/60"
            />
            {labels.projected}
          </li>
        </ul>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={income} margin={{ top: 8, right: 8, left: 0 }}>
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
                contentStyle={tooltipStyle}
                itemStyle={{ color: "var(--popover-foreground)" }}
                formatter={(v, n) => [
                  full.format(Number(v)),
                  n === "salary" ? labels.salary : labels.billing,
                ]}
              />
              {(
                [
                  ["salary", "--s1"],
                  ["billing", "--s2"],
                ] as const
              ).map(([key, v], i) => (
                <Bar
                  key={key}
                  dataKey={key}
                  stackId="income"
                  isAnimationActive={false}
                  radius={i === 1 ? [4, 4, 0, 0] : 0}
                >
                  {income.map((p, idx) => (
                    <Cell
                      key={p.label}
                      // 2px surface gap between segments; projections are
                      // lighter with a dashed outline so they never pass as real.
                      fill={`var(${v})`}
                      fillOpacity={idx >= split ? 0.4 : 1}
                      stroke={idx >= split ? `var(${v})` : "var(--card)"}
                      strokeWidth={idx >= split ? 1 : 2}
                      strokeDasharray={idx >= split ? "4 3" : undefined}
                    />
                  ))}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-semibold">{labels.capitalTitle}</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={capital} margin={{ top: 8, right: 16, left: 0 }}>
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
                domain={[0, "auto"]}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                itemStyle={{ color: "var(--popover-foreground)" }}
                formatter={(v) => [full.format(Number(v)), labels.capital]}
              />
              <ReferenceLine
                y={variableNow}
                stroke="var(--s3)"
                strokeDasharray="5 4"
                label={{
                  value: `${labels.variable} ${compact.format(variableNow)}`,
                  position: "insideTopLeft",
                  fill: "var(--foreground)",
                  fontSize: 11,
                }}
              />
              <ReferenceLine
                y={stableNow}
                stroke="var(--s4)"
                strokeDasharray="5 4"
                label={{
                  value: `${labels.stable} ${compact.format(stableNow)}`,
                  position: "insideBottomLeft",
                  fill: "var(--foreground)",
                  fontSize: 11,
                }}
              />
              <Line
                dataKey="capital"
                stroke="var(--s1)"
                strokeWidth={2}
                dot={{
                  r: 4,
                  fill: "var(--s1)",
                  stroke: "var(--card)",
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
