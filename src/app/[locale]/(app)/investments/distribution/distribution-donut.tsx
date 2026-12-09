"use client";

import { useMemo } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

export interface DonutSlice {
  key: string;
  label: string;
  /** Slot in the fixed categorical order (1-8); 0 = neutral "other". */
  slot: number;
  /** Display amount in `currency`; the money math happens server-side. */
  value: number;
  share: number;
}

// Validated categorical palette (light/dark steps of the same eight hues).
const COLORS = `
.viz-donut{--s0:#8a8a8a;--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--s7:#6a4ce2;--s8:#ec4647;--s9:#1e27f3;--s10:#ff7b7b;--s11:#2f66ff;--s12:#e30513;--s13:#24adfa;--s14:#26a17b;--s15:#b22234;--s16:#74acdf}
.dark .viz-donut{--s0:#7a7a7a;--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--s7:#9887ef;--s8:#eb6263;--s9:#1e27f3;--s10:#ff9a9a;--s11:#6b8cff;--s12:#ff3b4a;--s13:#52c1ff;--s14:#2fbf94;--s15:#d63a4c;--s16:#8dbfe8}
`;

const RAD = Math.PI / 180;

export function DonutChart({
  title,
  slices,
  currency,
  locale,
  tableLabel,
}: {
  title: string;
  slices: DonutSlice[];
  currency: string;
  locale: string;
  tableLabel: string;
}) {
  const pct = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "percent",
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    [locale],
  );
  const money = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }),
    [locale, currency],
  );
  const fill = (slot: number) => `var(--s${slot})`;

  // Name and share written beside the slice, on a leader line (direct labels).
  const label = (p: {
    cx?: number;
    cy?: number;
    midAngle?: number;
    outerRadius?: number;
    index?: number;
  }) => {
    const { cx = 0, cy = 0, midAngle = 0, outerRadius = 0, index = 0 } = p;
    const s = slices[index];
    // Slivers collide when labelled; the legend below names them instead.
    if (s.share < 0.05) return null;
    const x = cx + (outerRadius + 16) * Math.cos(-midAngle * RAD);
    const y = cy + (outerRadius + 16) * Math.sin(-midAngle * RAD);
    const right = x > cx;
    const x0 = cx + outerRadius * Math.cos(-midAngle * RAD);
    const y0 = cy + outerRadius * Math.sin(-midAngle * RAD);
    return (
      <g>
        <line
          x1={x0}
          y1={y0}
          x2={x}
          y2={y}
          stroke="var(--muted-foreground)"
          strokeWidth={1}
        />
        <text
          x={x}
          y={y}
          textAnchor={right ? "start" : "end"}
          dominantBaseline="central"
          className="fill-foreground text-[11px]"
        >
          <tspan x={x}>{s.label}</tspan>
          <tspan x={x} dy="1.25em" className="fill-muted-foreground">
            {pct.format(s.share)}
          </tspan>
        </text>
      </g>
    );
  };

  return (
    <section className="viz-donut rounded-xl border bg-card p-5">
      <style>{COLORS}</style>
      <h2 className="font-semibold">{title}</h2>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart margin={{ top: 12, right: 78, bottom: 12, left: 78 }}>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="label"
              innerRadius="52%"
              outerRadius="78%"
              startAngle={90}
              endAngle={-270}
              // 2px surface gap between slices, as the mark specs ask.
              stroke="var(--card)"
              strokeWidth={2}
              label={label}
              labelLine={false}
              isAnimationActive={false}
            >
              {slices.map((s) => (
                <Cell key={s.key} style={{ fill: fill(s.slot) }} />
              ))}
            </Pie>
            <Tooltip
              formatter={(v, _n, item) => [
                `${money.format(Number(v))} · ${pct.format((item.payload as DonutSlice).share)}`,
                (item.payload as DonutSlice).label,
              ]}
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--popover-foreground)",
              }}
              itemStyle={{ color: "var(--popover-foreground)" }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-sm"
              style={{ background: fill(s.slot) }}
            />
            {s.label}{" "}
            <span className="text-muted-foreground">{pct.format(s.share)}</span>
          </li>
        ))}
      </ul>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">
          {tableLabel}
        </summary>
        <table className="mt-2 w-full">
          <tbody>
            {slices.map((s) => (
              <tr key={s.key} className="border-t">
                <td className="py-1">
                  <span
                    aria-hidden
                    className="mr-2 inline-block size-2.5 rounded-sm"
                    style={{ background: fill(s.slot) }}
                  />
                  {s.label}
                </td>
                <td className="text-right tabular-nums">
                  {money.format(s.value)}
                </td>
                <td className="w-16 text-right text-muted-foreground tabular-nums">
                  {pct.format(s.share)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
