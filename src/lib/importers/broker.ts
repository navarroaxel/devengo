import { parseAmount, type NumberFormat } from "@/lib/money";
import type { TxnType } from "@/lib/investments/types";
import { parseDate, type DateFormat } from "./sheet";

export interface BrokerMapping {
  date: string;
  type: string;
  symbol?: string;
  quantity?: string;
  price?: string;
  fees?: string;
  amount?: string;
  dateFormat: DateFormat;
  numberFormat: NumberFormat;
}

export interface BrokerRow {
  date: string;
  type: TxnType;
  symbol: string | null;
  quantity: string | null; // positive
  price: string | null; // positive
  fees: string; // positive
  amount: string | null; // positive, for non-trade rows
}

export type BrokerError =
  | "invalidDate"
  | "unknownType"
  | "missingSymbol"
  | "invalidQuantity"
  | "invalidPrice"
  | "invalidAmount";

export interface BrokerRowResult {
  line: number;
  row?: BrokerRow;
  errors: BrokerError[];
  /** Raw type text, to show what could not be recognised. */
  rawType: string;
}

const strip = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

// Ordered: first match wins. Covers Spanish (Bull Market) and English (XTB)
// wording by substring, since exact labels vary between exports.
const TYPE_RULES: [RegExp, TxnType][] = [
  [/amortiz/, "amortization"],
  [/dividend/, "dividend"],
  [/cupon|renta|coupon|interest|interes/, "coupon"],
  [/comision|commission|fee|arancel|derecho/, "fee"],
  [/deposit|ingreso de fondos|acreditacion|transferencia recibida/, "deposit"],
  [/withdraw|retiro|extraccion|egreso|transferencia enviada/, "withdrawal"],
  [/compra|purchase|buy|bought|suscripcion/, "buy"],
  [/venta|sell|sale|sold|rescate/, "sell"],
];

export function normalizeType(raw: string): TxnType | null {
  const s = strip(raw);
  if (!s) return null;
  for (const [re, t] of TYPE_RULES) if (re.test(s)) return t;
  return null;
}

const cell = (row: Record<string, string>, col?: string) =>
  col ? (row[col] ?? "").trim() : "";

const abs = (v: string) => v.replace(/^-/, "");

export function mapBrokerRows(
  rows: Record<string, string>[],
  m: BrokerMapping,
): BrokerRowResult[] {
  const out: BrokerRowResult[] = [];
  rows.forEach((raw, i) => {
    if (Object.values(raw).every((v) => !String(v ?? "").trim())) return;
    const errors: BrokerError[] = [];
    const rawType = cell(raw, m.type);

    const date = parseDate(cell(raw, m.date), m.dateFormat);
    if (!date) errors.push("invalidDate");
    const type = normalizeType(rawType);
    if (!type) errors.push("unknownType");

    const symbol = cell(raw, m.symbol).toUpperCase() || null;
    const qRaw = parseAmount(cell(raw, m.quantity), m.numberFormat);
    const pRaw = parseAmount(cell(raw, m.price), m.numberFormat);
    const aRaw = parseAmount(cell(raw, m.amount), m.numberFormat);
    const feesRaw = parseAmount(cell(raw, m.fees), m.numberFormat);

    const quantity = qRaw && Number(abs(qRaw)) > 0 ? abs(qRaw) : null;
    const price = pRaw && Number(abs(pRaw)) > 0 ? abs(pRaw) : null;
    const amount = aRaw && Number(abs(aRaw)) > 0 ? abs(aRaw) : null;

    if (type === "buy" || type === "sell") {
      if (!symbol) errors.push("missingSymbol");
      if (!quantity) errors.push("invalidQuantity");
      if (!price) errors.push("invalidPrice");
    } else if (
      type === "dividend" ||
      type === "coupon" ||
      type === "amortization"
    ) {
      if (!symbol) errors.push("missingSymbol");
      if (!amount) errors.push("invalidAmount");
    } else if (type) {
      if (!amount) errors.push("invalidAmount");
    }

    out.push({
      line: i + 1,
      errors,
      rawType,
      row: errors.length
        ? undefined
        : {
            date: date!,
            type: type!,
            symbol,
            quantity,
            price,
            fees: feesRaw ? abs(feesRaw) : "0",
            amount,
          },
    });
  });
  return out;
}

const GUESSES: Record<string, RegExp> = {
  date: /^(fecha|date|time|fecha de concertacion|fecha de liquidacion|fecha operacion)/i,
  type: /^(tipo|type|operacion|movimiento|concepto|action|tipo de operacion)/i,
  symbol:
    /^(ticker|simbolo|símbolo|symbol|especie|instrumento|instrument|activo)/i,
  quantity: /^(cantidad|quantity|nominales|volume|volumen|qty)/i,
  price: /^(precio|price|open price|cotizacion|cotización)/i,
  fees: /^(comision|comisión|comisiones|fee|fees|commission|gastos|aranceles)/i,
  amount: /^(importe|monto|amount|total|neto|profit|valor)/i,
};

export function guessBrokerMapping(headers: string[]): Partial<BrokerMapping> {
  const out: Record<string, string> = {};
  for (const [key, re] of Object.entries(GUESSES)) {
    const h = headers.find((x) => re.test(x.trim()));
    if (h) out[key] = h;
  }
  return out as Partial<BrokerMapping>;
}
