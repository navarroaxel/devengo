import { z } from "zod";
import {
  DATA912_KINDS,
  INSTRUMENT_TYPES,
  TXN_TYPES,
  type TxnType,
} from "@/lib/investments/types";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** "" means not provided. */
const optAmount = z
  .string()
  .trim()
  .regex(/^(\d+([.,]\d{1,8})?)?$/);
const positive = (v: string) => Number(v.replace(",", ".")) > 0;

export const instrumentSchema = z.object({
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9.\-]{1,20}$/),
  name: z.string().trim().min(1).max(100),
  type: z.enum(INSTRUMENT_TYPES),
  currency: z.string().min(2).max(10),
  market: z.string().trim().min(1).max(20),
  priceDivisor: z.number().int().min(1).max(1000),
  yahooSymbol: z.string().trim().max(30),
  coingeckoId: z.string().trim().max(60),
  data912Kind: z.enum(["", ...DATA912_KINDS]),
  data912Symbol: z.string().trim().max(30),
  fciName: z.string().trim().max(120),
});
export type InstrumentInput = z.infer<typeof instrumentSchema>;

/** A CEDEAR ticker typed with or without the ".AR" the app appends. */
export const cedearTickerSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((s) => s.replace(/\.AR$/, ""))
  .pipe(z.string().regex(/^[A-Z0-9]{1,12}$/));

const NEEDS_INSTRUMENT: TxnType[] = [
  "buy",
  "sell",
  "dividend",
  "coupon",
  "amortization",
  "interest",
];
const IS_TRADE: TxnType[] = ["buy", "sell"];

export const investmentTxnSchema = z
  .object({
    date: isoDate,
    type: z.enum(TXN_TYPES),
    accountId: z.string().uuid(),
    instrumentId: z.string().uuid().nullable(),
    quantity: optAmount,
    price: optAmount,
    fees: optAmount,
    amount: optAmount,
    // New buys only: also record a same-day deposit so the account cash isn't negative.
    fundWithDeposit: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    const bad = (path: string) =>
      ctx.addIssue({ code: "custom", path: [path], message: "invalid" });
    if (NEEDS_INSTRUMENT.includes(v.type) && !v.instrumentId)
      bad("instrumentId");
    if (IS_TRADE.includes(v.type)) {
      if (!v.quantity || !positive(v.quantity)) bad("quantity");
      if (!v.price || !positive(v.price)) bad("price");
    } else if (v.type === "interest") {
      if (!v.quantity || !positive(v.quantity)) bad("quantity");
    } else if (!v.amount || !positive(v.amount)) {
      bad("amount");
    }
  });
export type InvestmentTxnInput = z.infer<typeof investmentTxnSchema>;

export const brokerImportSchema = z.object({
  filename: z.string().max(255),
  source: z.enum(["bullmarket", "xtb", "other"]),
  accountId: z.string().uuid(),
  createMissingInstruments: z.boolean(),
  defaultType: z.enum(INSTRUMENT_TYPES),
  defaultCurrency: z.string().min(2).max(10),
  defaultMarket: z.string().trim().min(1).max(20),
  rowsTotal: z.number().int().min(0),
  rows: z
    .array(
      z.object({
        date: isoDate,
        type: z.enum(TXN_TYPES),
        symbol: z.string().max(30).nullable(),
        quantity: z
          .string()
          .regex(/^\d+(\.\d+)?$/)
          .nullable(),
        price: z
          .string()
          .regex(/^\d+(\.\d+)?$/)
          .nullable(),
        fees: z.string().regex(/^\d+(\.\d+)?$/),
        amount: z
          .string()
          .regex(/^\d+(\.\d+)?$/)
          .nullable(),
      }),
    )
    .max(20000),
});
