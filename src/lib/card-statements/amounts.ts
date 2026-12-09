import Decimal from "decimal.js";

// Argentine formatting: "." thousands, "," decimals; sign is a leading or
// trailing "-". A lone "-" or "-,--" means "no amount" and never matches.
export const AMOUNT_SOURCE = String.raw`-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}-?`;

export function parseAmount(token: string): string {
  const neg = token.startsWith("-") || token.endsWith("-");
  const digits = token.replace(/[-.]/g, "").replace(",", ".");
  const d = new Decimal(digits);
  return (neg ? d.neg() : d).toFixed(2);
}

const MONTHS: Record<string, number> = {
  ene: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  sep: 9,
  set: 9,
  oct: 10,
  nov: 11,
  dic: 12,
};

export function monthNumber(name: string): number | null {
  return MONTHS[name.toLowerCase().slice(0, 3)] ?? null;
}

export function isoDate(year: number, month: number, day: number): string {
  const y = year < 100 ? 2000 + year : year;
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function sumStrings(values: (string | null)[]): string {
  return values
    .reduce((acc, v) => (v ? acc.plus(v) : acc), new Decimal(0))
    .toFixed(2);
}

export interface AmountToken {
  start: number;
  end: number;
  value: string;
}

export function amountTokens(line: string): AmountToken[] {
  return [...line.matchAll(new RegExp(AMOUNT_SOURCE, "g"))].map((m) => ({
    start: m.index!,
    end: m.index! + m[0].length,
    value: parseAmount(m[0]),
  }));
}

export interface Columns {
  pesosEnd: number;
  dolaresEnd: number;
}

/**
 * Assigns right-aligned amount tokens to the PESOS or DOLARES column.
 * Tokens that sit left of the pesos column (figures quoted inside the
 * description, original amounts of payments) are dropped.
 */
export function splitColumns(
  line: string,
  cols: Columns,
  opts: { from?: number; slack?: number; usdFrom?: number } = {},
): { ars: string | null; usd: string | null } {
  const { from = 0, slack = 3 } = opts;
  const usdFrom = opts.usdFrom ?? (cols.pesosEnd + cols.dolaresEnd) / 2;
  let ars: string | null = null;
  let usd: string | null = null;
  for (const t of amountTokens(line)) {
    if (t.start < from || t.end < cols.pesosEnd - slack) continue;
    if (t.end > usdFrom) usd = t.value;
    else ars = t.value;
  }
  return { ars, usd };
}

export function parseCols(header: string): Columns | null {
  const p = header.indexOf("PESOS");
  const d = header.indexOf("DOLARES");
  if (p < 0 || d < 0) return null;
  return { pesosEnd: p + 5, dolaresEnd: d + 7 };
}
