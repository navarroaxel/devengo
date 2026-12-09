import { isoDate, monthNumber, parseAmount, sumStrings } from "./amounts";
import type { ParsedStatement, StatementLine } from "./types";

const MONEY = String.raw`-?\s*(US)?\$\s*(-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})`;
const DETAIL = new RegExp(
  String.raw`^\s*(\d{1,2})/([a-z]{3})\s+(.+?)\s{2,}(?:(\d{1,2})/(\d{1,2})\s+)?(\d{3,})\s+((?:${MONEY}\s*)+)$`,
  "i",
);

function moneyColumns(s: string) {
  let ars: string | null = null;
  let usd: string | null = null;
  for (const m of s.matchAll(new RegExp(MONEY, "g"))) {
    const neg = /^-/.test(m[0].trim()) || m[2].startsWith("-");
    const v = parseAmount(m[2].replace(/^-/, ""));
    const signed = neg ? `-${v}` : v;
    if (m[1]) usd = signed;
    else ars = signed;
  }
  return { ars, usd };
}

/**
 * Mercado Pago card statement. Line dates carry no year, so it is inferred
 * from `yearHint` (the statement's closing year) and rolled back when a line
 * is later in the year than the closing month.
 */
export function parseMercadoPago(
  text: string,
  yearHint: number,
): ParsedStatement {
  const rows = text.split("\n");
  const ci = rows.findIndex((l) => /Fecha de cierre/.test(l));
  const cm = rows
    .slice(ci, ci + 4)
    .join("\n")
    .match(/(\d{1,2}) de ([a-záéíóú]+)/i);
  const closeMonth = cm && monthNumber(cm[2]);
  if (ci < 0 || !cm || !closeMonth || !/DETALLE DE MOVIMIENTOS/.test(text))
    throw new Error("not a Mercado Pago statement");
  const closingDate = isoDate(yearHint, closeMonth, +cm[1]);

  const start = rows.findIndex((l) => /DETALLE DE MOVIMIENTOS/.test(l));
  const lines: StatementLine[] = [];
  let printedTotal = { ars: "0.00", usd: "0.00" };
  for (let i = start + 1; i < rows.length; i++) {
    const row = rows[i];
    if (/^\s*Total a pagar/.test(row)) {
      const t = moneyColumns(row);
      printedTotal = { ars: t.ars ?? "0.00", usd: t.usd ?? "0.00" };
      break;
    }
    const m = row.match(DETAIL);
    if (!m) continue;
    const month = monthNumber(m[2]);
    if (!month) continue;
    const year = month > closeMonth ? yearHint - 1 : yearHint;
    const { ars, usd } = moneyColumns(m[7]);
    lines.push({
      date: isoDate(year, month, +m[1]),
      description: m[3].replace(/\s+/g, " ").trim(),
      ars,
      usd,
      instalment: m[4] ? { n: +m[4], m: +m[5] } : null,
      reference: m[6],
      kind: "expense",
    });
  }

  return {
    layout: "mercadopago",
    closingDate,
    lines,
    checks: [
      {
        name: "ARS total",
        expected: printedTotal.ars,
        actual: sumStrings(lines.map((l) => l.ars)),
      },
      {
        name: "USD total",
        expected: printedTotal.usd,
        actual: sumStrings(lines.map((l) => l.usd)),
      },
    ],
  };
}
