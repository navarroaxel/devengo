import Decimal from "decimal.js";
import { rentType } from "@/lib/distribution";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

interface Row {
  symbol: string;
  name: string;
  type?: string;
  currency?: string;
  baseValue: Decimal | null;
}

export interface HoldingFilters {
  /** Free text over ticker and description. */
  query?: string;
  /** Instrument types to keep (stock, bond, crypto...); empty = all. */
  types?: string[];
  /** Rent types to keep (usd_s, usd_var...); empty = all. */
  rents?: string[];
  /** Account ids (exchange or broker) to keep; empty = all. */
  accounts?: string[];
}

/** The rent type of a holding, as used by the dashboard breakdown. */
export const holdingRent = (h: Row): string =>
  rentType(h.type ?? "", h.symbol, h.currency ?? "");
interface TypeGroup<R extends Row> {
  rows: R[];
  baseValue: Decimal;
}
interface AccountGroup<R extends Row, T extends TypeGroup<R>> {
  accountId: string;
  types: T[];
  baseValue: Decimal;
}

/** True when every word of `query` appears in the ticker or the description. */
export const matchesHolding = (h: Row, query: string): boolean => {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(`${h.symbol} ${h.name}`);
  return words.every((w) => hay.includes(w));
};

/**
 * Keeps only the holdings that match `query`, drops the groups left empty and
 * recomputes the subtotals and the grand total from what remains.
 */
export function filterHoldings<
  R extends Row,
  T extends TypeGroup<R>,
  G extends AccountGroup<R, T>,
>(
  groups: G[],
  total: Decimal,
  filters: HoldingFilters | string,
): { groups: G[]; total: Decimal } {
  const f: HoldingFilters =
    typeof filters === "string" ? { query: filters } : filters;
  const types = f.types ?? [];
  const rents = f.rents ?? [];
  const accounts = f.accounts ?? [];
  const query = f.query ?? "";
  if (!norm(query) && !types.length && !rents.length && !accounts.length)
    return { groups, total };
  const keep = (r: R) =>
    matchesHolding(r, query) &&
    (!types.length || types.includes(r.type ?? "")) &&
    (!rents.length || rents.includes(holdingRent(r)));
  const sum = (rows: R[]) =>
    rows.reduce((s, r) => s.plus(r.baseValue ?? 0), new Decimal(0));
  const out: G[] = [];
  for (const g of groups) {
    if (accounts.length && !accounts.includes(g.accountId)) continue;
    const types = g.types
      .map((ty) => {
        const rows = ty.rows.filter(keep);
        return { ...ty, rows, baseValue: sum(rows) };
      })
      .filter((ty) => ty.rows.length > 0);
    if (!types.length) continue;
    out.push({
      ...g,
      types,
      baseValue: types.reduce((s, ty) => s.plus(ty.baseValue), new Decimal(0)),
    });
  }
  return {
    groups: out,
    total: out.reduce((s, g) => s.plus(g.baseValue), new Decimal(0)),
  };
}
