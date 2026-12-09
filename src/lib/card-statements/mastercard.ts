import {
  amountTokens,
  isoDate,
  monthNumber,
  parseCols,
  splitColumns,
  sumStrings,
  type Columns,
} from "./amounts";
import type { ParsedStatement, StatementCheck, StatementLine } from "./types";

const DETAIL_LINE = /^\s*(\d{2})-([A-Za-z]{3})\.?-(\d{2})\s+(.*)$/;
const INSTALMENT = /\s+(\d{2})\/(\d{2})\s*$/;

// Foreign purchases print "(USA,USD,   7,53)" after the merchant name.
function cleanDescription(raw: string): string {
  return raw
    .replace(/\([A-Z]{2,3},[A-Z]{3},\s*[\d.,]+\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function closingDate(text: string): string | null {
  const m = text.match(
    /Estado de cuenta al:\s+(\d{2})-([A-Za-z]{3})\.?-(\d{2})/,
  );
  const month = m && monthNumber(m[2]);
  return m && month ? isoDate(+m[3], month, +m[1]) : null;
}

function figures(row: string, cols: Columns) {
  const { ars, usd } = splitColumns(row, cols);
  return { ars: ars ?? "0.00", usd: usd ?? "0.00" };
}

/** Banco Macro (ex Itau) and Banco Ciudad MasterCard statements. */
export function parseMastercard(text: string): ParsedStatement {
  const rows = text.split("\n");
  const closing = closingDate(text);
  const consIdx = rows.findIndex((l) => /RESUMEN CONSOLIDADO/.test(l));
  // Statements without purchases have no DETALLES block, only the summary.
  const totalIdx = rows.findIndex((l) => /TOTAL TITULAR/.test(l));
  const detIdx = rows.findIndex((l) => /^DETALLES DEL MES/.test(l));
  const summaryEnd = detIdx >= 0 ? detIdx : totalIdx;
  if (!closing || consIdx < 0 || summaryEnd < 0)
    throw new Error("not a MasterCard statement");
  const consCols = parseCols(rows[consIdx]);
  const detHeaderIdx = rows.findIndex(
    (l, i) =>
      detIdx >= 0 && i > detIdx && /NRO CUPON/.test(l) && /PESOS/.test(l),
  );
  let detCols = detHeaderIdx >= 0 ? parseCols(rows[detHeaderIdx]) : null;
  if (!consCols) throw new Error("column header not found");
  let couponEnd =
    detHeaderIdx >= 0 ? rows[detHeaderIdx].indexOf("NRO CUPON") + 9 : 0;

  // Summary block: balances plus fee/tax rows listed after SUBTOTAL.
  let pending = { ars: "0.00", usd: "0.00" };
  let actual = { ars: "0.00", usd: "0.00" };
  const lines: StatementLine[] = [];
  const fees: StatementLine[] = [];
  let afterSubtotal = false;
  for (let i = consIdx + 1; i < summaryEnd; i++) {
    const row = rows[i];
    const label = row.replace(/\d{2}-[A-Za-z]{3}\.?-\d{2}/, "").trim();
    if (!label) continue;
    if (/^SALDO PENDIENTE/.test(label)) pending = figures(row, consCols);
    else if (/^SALDO ACTUAL/.test(label)) actual = figures(row, consCols);
    else if (/^SUBTOTAL/.test(label)) afterSubtotal = true;
    else if (afterSubtotal && !/^(PAGO MINIMO|TOTAL)/.test(label)) {
      const { ars, usd } = splitColumns(row, consCols);
      if (ars === null && usd === null) continue;
      const description = cleanDescription(label.replace(/\s{2,}.*$/, ""));
      fees.push({
        date: closing,
        description,
        ars,
        usd,
        instalment: null,
        reference: null,
        kind: "expense",
      });
    }
  }
  lines.push(...fees);

  const details: StatementLine[] = [];
  let totalTitular = { ars: "0.00", usd: "0.00" };
  for (
    let i = detHeaderIdx >= 0 ? detHeaderIdx + 1 : totalIdx;
    i < rows.length;
    i++
  ) {
    const row = rows[i];
    if (/NRO CUPON/.test(row) && /PESOS/.test(row)) {
      // Continuation pages repeat the header with shifted columns.
      detCols = parseCols(row) ?? detCols;
      couponEnd = row.indexOf("NRO CUPON") + 9;
      continue;
    }
    if (/TOTAL TITULAR/.test(row)) {
      totalTitular = figures(row, detCols ?? consCols);
      break;
    }
    if (!detCols) continue;
    const m = row.match(DETAIL_LINE);
    if (!m) continue;
    const month = monthNumber(m[2]);
    if (!month) continue;
    const tokens = amountTokens(row).filter((t) => t.start >= couponEnd);
    const { ars, usd } = splitColumns(row, detCols, { from: couponEnd });
    if (tokens.length === 0) continue; // "-" alone: nothing charged
    const bodyOffset = row.length - m[4].length;
    let body = row.slice(bodyOffset, tokens[0].start).trim();
    let reference: string | null = null;
    const c = body.match(/\s+(\d{5,6})$/);
    if (c) {
      reference = c[1];
      body = body.slice(0, c.index);
    }
    let instalment: StatementLine["instalment"] = null;
    const q = body.match(INSTALMENT);
    if (q && +q[2] >= +q[1] && +q[2] > 1) {
      instalment = { n: +q[1], m: +q[2] };
      body = body.slice(0, q.index);
    }
    details.push({
      date: isoDate(+m[3], month, +m[1]),
      description: cleanDescription(body),
      ars,
      usd,
      instalment,
      reference,
      kind: "expense",
    });
  }
  lines.unshift(...details);

  const checks: StatementCheck[] = [
    {
      name: "ARS detail total",
      expected: totalTitular.ars,
      actual: sumStrings(details.map((l) => l.ars)),
    },
    {
      name: "USD detail total",
      expected: totalTitular.usd,
      actual: sumStrings(details.map((l) => l.usd)),
    },
    {
      name: "ARS closing balance",
      expected: actual.ars,
      actual: sumStrings([
        pending.ars,
        totalTitular.ars,
        ...fees.map((l) => l.ars),
      ]),
    },
    {
      name: "USD closing balance",
      expected: actual.usd,
      actual: sumStrings([
        pending.usd,
        totalTitular.usd,
        ...fees.map((l) => l.usd),
      ]),
    },
  ];
  return { layout: "mastercard", closingDate: closing, lines, checks };
}
