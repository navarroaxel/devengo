import {
  amountTokens,
  type Columns,
  isoDate,
  monthNumber,
  parseCols,
  splitColumns,
  sumStrings,
} from "./amounts";
import type { ParsedStatement, StatementCheck, StatementLine } from "./types";

const HEADER = /FECHA\s+COMPROBANTE\s+DETALLE DE TRANSACCION\s+PESOS\s+DOLARES/;
// Amounts sit up to ~11 characters left of the PESOS header on some layouts.
const SLACK = 15;
// ARS amounts end between 11 left and 8 right of the PESOS header, USD ones 12+ right.
const visaOpts = (cols: Columns) => ({
  slack: SLACK,
  usdFrom: cols.pesosEnd + 9,
});
const DATE_LINE = /^\s+(\d{2})\.(\d{2})\.(\d{2})\s+(.*)$/;
const VOUCHER = /^(\d{4,6}[*A-Za-z]?)\s{2,}(.*)$/;

function classify(description: string): StatementLine["kind"] {
  if (/^SU PAGO\b/i.test(description)) return "payment";
  if (/^(CANCEL\.DEUDA|TRANSFERENCIA DEUDA)/i.test(description))
    return "transfer";
  return "expense";
}

function cleanDescription(raw: string): string {
  return raw
    .replace(/\(\s*[\d.,]+\s*\)/g, "") // tax base quoted in parentheses
    .replace(/\s+\$\s*$/, "")
    .replace(/\s+USD\s+(USD\s+)?[\d.,]+\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function closingDate(text: string): string | null {
  const m = text.match(
    /CIERRE ACTUAL:?\s+(\d{2})\s+([A-Za-z]{3})\.?\s+(\d{2})/,
  );
  const month = m && monthNumber(m[2]);
  return m && month ? isoDate(+m[3], month, +m[1]) : null;
}

/** Printed closing balances, ARS and USD, from the summary block. */
function closingBalances(text: string): { ars: string; usd: string } | null {
  const amt = String.raw`(-?[\d.]+,\d{2}-?)`;
  const old = text.match(
    new RegExp(
      String.raw`SALDO ACTUAL\s+\$\s+${amt}[^\n]*\n[^\n]*?U\$S\s+${amt}`,
    ),
  );
  const modern = text.match(
    new RegExp(String.raw`\d{2} [A-Za-z]{3} \d{2}\s+${amt}\s+${amt}`),
  );
  const m = old ?? modern;
  if (!m) return null;
  const [a, u] = amountTokens(`${m[1]} ${m[2]}`);
  return { ars: a.value, usd: u.value };
}

export function parseVisa(text: string): ParsedStatement {
  const rows = text.split("\n").map((l) => l.replace(/\s+_\s*$/, ""));
  const headerIdx = rows.findIndex((l) => HEADER.test(l));
  const closing = closingDate(text);
  if (headerIdx < 0 || !closing) throw new Error("not a Visa statement");
  let cols = parseCols(rows[headerIdx])!;

  const lines: StatementLine[] = [];
  let opening = { ars: "0.00", usd: "0.00" };
  let actualArs: string | null = null;

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (/^\s*_{10,}/.test(row) || /^\s*SALDO ACTUAL/.test(row)) {
      const m = row.match(/SALDO ACTUAL\s+\$\s+(\S+)/);
      if (m) {
        actualArs = amountTokens(m[1])[0]?.value ?? null;
        break;
      }
      continue;
    }
    if (/^\s+SALDO ANTERIOR/.test(row)) {
      const { ars, usd } = splitColumns(row, cols, visaOpts(cols));
      opening = { ars: ars ?? "0.00", usd: usd ?? "0.00" };
      continue;
    }
    if (HEADER.test(row)) {
      cols = parseCols(row)!; // continuation pages can shift the columns
      continue;
    }
    if (/Total Consumos/i.test(row)) continue;
    const m = row.match(DATE_LINE);
    if (!m) continue;
    const month = +m[2];
    let { ars, usd } = splitColumns(row, cols, visaOpts(cols));
    if (ars === null && usd === null) continue;

    const bodyOffset = row.length - m[4].length;
    const colStart = Math.min(
      ...amountTokens(row)
        .filter((t) => t.end >= cols.pesosEnd - SLACK)
        .map((t) => t.start),
    );
    let body = row.slice(bodyOffset, colStart).trim();
    // Some USD taxes are misaligned; the label says which currency they are.
    if (usd === null && ars !== null && /\sUSD$/.test(body)) {
      usd = ars;
      ars = null;
    }
    let reference: string | null = null;
    const v = body.match(VOUCHER);
    if (v) {
      reference = v[1];
      body = v[2];
    }
    let instalment: StatementLine["instalment"] = null;
    const c = body.match(/\s+Cuota\s+(\d{2})\/(\d{2})\s*$/i);
    if (c) {
      instalment = { n: +c[1], m: +c[2] };
      body = body.slice(0, c.index);
    }
    const description = cleanDescription(body);
    lines.push({
      date: isoDate(+m[3], month, +m[1]),
      description,
      ars,
      usd,
      instalment,
      reference,
      kind: classify(description),
    });
  }

  const checks: StatementCheck[] = [];
  const closingBal = closingBalances(text);
  checks.push({
    name: "ARS balance",
    expected: actualArs ?? closingBal?.ars ?? "missing",
    actual: sumStrings([opening.ars, ...lines.map((l) => l.ars)]),
  });
  checks.push({
    name: "USD balance",
    expected: closingBal?.usd ?? "missing",
    actual: sumStrings([opening.usd, ...lines.map((l) => l.usd)]),
  });
  return { layout: "visa", closingDate: closing, lines, checks };
}
