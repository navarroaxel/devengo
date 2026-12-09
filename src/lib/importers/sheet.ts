import { parseAmount, type NumberFormat } from "@/lib/money";

export type DateFormat = "dmy" | "mdy" | "ymd";
export type AmountMode = "signed" | "expenses_positive";

export interface SheetMapping {
  date: string;
  amount: string;
  /** Optional separate column for income (sheets with Gastos/Ingresos). */
  incomeAmount?: string;
  description?: string;
  category?: string;
  account?: string;
  currency?: string;
  dateFormat: DateFormat;
  numberFormat: NumberFormat;
  amountMode: AmountMode;
}

export interface ParsedRow {
  date: string; // yyyy-MM-dd
  amount: string; // signed decimal string
  description: string;
  categoryName: string | null;
  accountName: string | null;
  currency: string | null;
}

export type RowError = "invalidDate" | "invalidAmount";

export interface RowResult {
  line: number; // 1-based data row, as seen in the sheet minus the header
  row?: ParsedRow;
  errors: RowError[];
}

/** Returns yyyy-MM-dd or null. Accepts / - . separators and 2-digit years. */
export function parseDate(raw: string, format: DateFormat): string | null {
  const m = raw.trim().match(/^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})/);
  if (!m) return null;
  const [a, b, c] = [m[1], m[2], m[3]].map(Number);
  let y: number, mo: number, d: number;
  if (format === "ymd") [y, mo, d] = [a, b, c];
  else if (format === "dmy") [d, mo, y] = [a, b, c];
  else [mo, d, y] = [a, b, c];
  if (y < 100) y += 2000;
  if (y < 1970 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  )
    return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function cell(row: Record<string, string>, col?: string) {
  return col ? (row[col] ?? "").trim() : "";
}

/** Maps raw CSV rows to validated rows. Fully blank rows are skipped. */
export function mapSheetRows(
  rows: Record<string, string>[],
  m: SheetMapping,
): RowResult[] {
  const out: RowResult[] = [];
  rows.forEach((raw, i) => {
    if (Object.values(raw).every((v) => !String(v ?? "").trim())) return;
    const errors: RowError[] = [];

    const date = parseDate(cell(raw, m.date), m.dateFormat);
    if (!date) errors.push("invalidDate");

    const income = cell(raw, m.incomeAmount);
    const expense = cell(raw, m.amount);
    let amount: string | null = null;
    if (income && parseAmount(income, m.numberFormat)) {
      // Income column wins when filled; always positive.
      amount = parseAmount(income, m.numberFormat)!.replace(/^-/, "");
    } else if (expense) {
      const v = parseAmount(expense, m.numberFormat);
      if (v !== null) {
        amount = m.amountMode === "expenses_positive" ? negate(v, expense) : v;
      }
    }
    if (amount === null || /^-?0+(\.0+)?$/.test(amount)) {
      errors.push("invalidAmount");
    }

    out.push({
      line: i + 1,
      errors,
      row:
        errors.length === 0
          ? {
              date: date!,
              amount: amount!,
              description: cell(raw, m.description),
              categoryName: cell(raw, m.category) || null,
              accountName: cell(raw, m.account) || null,
              currency: cell(raw, m.currency).toUpperCase() || null,
            }
          : undefined,
    });
  });
  return out;
}

// In "expenses positive" sheets, a plain positive number is an expense and an
// explicitly negative one is a refund (income).
function negate(parsed: string, raw: string) {
  const explicitlyNegative = parsed.startsWith("-");
  const abs = parsed.replace(/^-/, "");
  void raw;
  return explicitlyNegative ? abs : `-${abs}`;
}

const GUESSES: Record<
  keyof Pick<
    SheetMapping,
    | "date"
    | "amount"
    | "incomeAmount"
    | "description"
    | "category"
    | "account"
    | "currency"
  >,
  RegExp
> = {
  date: /^(fecha|date|dia|día)$/i,
  amount: /^(monto|importe|amount|gasto|gastos|valor|total)$/i,
  incomeAmount: /^(ingreso|ingresos|income)$/i,
  description: /^(descripci[oó]n|detalle|concepto|description|nota|notas)$/i,
  category: /^(categor[ií]a|rubro|category|tipo)$/i,
  account: /^(cuenta|account|medio( de pago)?|tarjeta)$/i,
  currency: /^(moneda|currency|divisa)$/i,
};

/** Best-effort column guesses from header names (Spanish and English). */
export function guessMapping(headers: string[]): Partial<SheetMapping> {
  const out: Record<string, string> = {};
  for (const [key, re] of Object.entries(GUESSES)) {
    const h = headers.find((x) => re.test(x.trim()));
    if (h) out[key] = h;
  }
  return out as Partial<SheetMapping>;
}
