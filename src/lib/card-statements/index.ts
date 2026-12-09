import Decimal from "decimal.js";
import { parseMastercard } from "./mastercard";
import { parseMercadoPago } from "./mercadopago";
import { parseVisa } from "./visa";
import type { Layout, ParsedStatement } from "./types";

export type { CardId, Layout, ParsedStatement, StatementLine } from "./types";

/** Returns null for annual summaries (no statement tables) and anything unrecognised. */
export function detectLayout(text: string): Layout | null {
  if (/DETALLE DE MOVIMIENTOS/.test(text) && /Fecha de cierre/.test(text))
    return "mercadopago";
  if (/RESUMEN CONSOLIDADO/.test(text) && /TOTAL TITULAR/.test(text))
    return "mastercard";
  if (/DETALLE DE TRANSACCION/.test(text) && /CIERRE ACTUAL/.test(text))
    return "visa";
  return null;
}

export function parseStatement(
  text: string,
  opts: { yearHint?: number } = {},
): ParsedStatement | null {
  switch (detectLayout(text)) {
    case "visa":
      return parseVisa(text);
    case "mastercard":
      return parseMastercard(text);
    case "mercadopago":
      return parseMercadoPago(text, opts.yearHint ?? new Date().getFullYear());
    default:
      return null;
  }
}

export interface Mismatch {
  name: string;
  expected: string;
  actual: string;
  difference: string;
}

/** Checks whose printed and computed figures differ by more than `tolerance`. */
export function reconcile(s: ParsedStatement, tolerance = 0.05): Mismatch[] {
  const out: Mismatch[] = [];
  for (const c of s.checks) {
    if (c.expected === "missing") {
      out.push({ ...c, difference: "n/a" });
      continue;
    }
    const diff = new Decimal(c.actual).minus(c.expected);
    if (diff.abs().gt(tolerance))
      out.push({ ...c, difference: diff.toFixed(2) });
  }
  return out;
}
