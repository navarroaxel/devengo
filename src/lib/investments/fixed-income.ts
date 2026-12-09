export interface FixedRow {
  symbol: string;
  name: string;
  type: string;
  accountName: string;
  /** Market value in USD. */
  value: number;
  ytm: number | null;
  duration: number | null;
  maturity: string | null;
  nextPayment: string | null;
  /** Interest expected in the next 12 months, USD. */
  interest12m: number;
  issuerType: string | null;
  law: string | null;
}

export interface FixedItem {
  symbol: string;
  name: string;
  type: string;
  value: number;
  share: number;
  ytm: number | null;
  duration: number | null;
  maturity: string | null;
  nextPayment: string | null;
  interest12m: number;
  accounts: string[];
}

export interface Bucket {
  key: string;
  value: number;
  share: number;
}

export interface FixedIncomeSummary {
  total: number;
  /** Value-weighted yield and duration over the rows that have one. */
  ytm: number | null;
  duration: number | null;
  interest12m: number;
  items: FixedItem[];
  byMaturityYear: Bucket[];
  byIssuerType: Bucket[];
  byLaw: Bucket[];
}

const wavg = (rows: { value: number; x: number | null }[]) => {
  const ok = rows.filter((r) => r.x !== null);
  const w = ok.reduce((s, r) => s + r.value, 0);
  return w > 0 ? ok.reduce((s, r) => s + r.value * r.x!, 0) / w : null;
};

function buckets(
  rows: FixedRow[],
  key: (r: FixedRow) => string,
  unknown: string,
): Bucket[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + r.value);
  const total = rows.reduce((s, r) => s + r.value, 0);
  return [...m.entries()]
    .map(([k, value]) => ({
      key: k,
      value,
      share: total ? (value / total) * 100 : 0,
    }))
    .sort(
      (a, b) =>
        Number(a.key === unknown) - Number(b.key === unknown) ||
        a.key.localeCompare(b.key),
    );
}

/**
 * Bonds and ONs held, merged across accounts per ticker, with portfolio-level
 * yield, duration and expected interest, and splits by maturity year, issuer
 * type and law. `unknown` stands for fact-sheet data not loaded yet.
 */
export function summarizeFixedIncome(
  rows: FixedRow[],
  unknown = "?",
): FixedIncomeSummary {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const by = new Map<string, FixedItem>();
  for (const r of rows) {
    const cur = by.get(r.symbol);
    if (cur) {
      cur.value += r.value;
      cur.interest12m += r.interest12m;
      if (!cur.accounts.includes(r.accountName))
        cur.accounts.push(r.accountName);
    } else
      by.set(r.symbol, {
        symbol: r.symbol,
        name: r.name,
        type: r.type,
        value: r.value,
        share: 0,
        ytm: r.ytm,
        duration: r.duration,
        maturity: r.maturity,
        nextPayment: r.nextPayment,
        interest12m: r.interest12m,
        accounts: [r.accountName],
      });
  }
  const items = [...by.values()]
    .map((i) => ({ ...i, share: total ? (i.value / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);
  return {
    total,
    ytm: wavg(rows.map((r) => ({ value: r.value, x: r.ytm }))),
    duration: wavg(rows.map((r) => ({ value: r.value, x: r.duration }))),
    interest12m: rows.reduce((s, r) => s + r.interest12m, 0),
    items,
    byMaturityYear: buckets(
      rows,
      (r) => r.maturity?.slice(0, 4) ?? unknown,
      unknown,
    ),
    byIssuerType: buckets(rows, (r) => r.issuerType ?? unknown, unknown),
    byLaw: buckets(rows, (r) => r.law ?? unknown, unknown),
  };
}
