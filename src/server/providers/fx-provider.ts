import type { RateType } from "@/lib/schemas/fx";

export interface FxQuote {
  date: string; // yyyy-MM-dd
  rateType: RateType;
  /** ARS per 1 USD, as a decimal string. */
  rate: string;
  source: string;
}

export interface FxProvider {
  /** Latest quotes. `today` is stamped on them (business timezone). */
  getCurrent(today: string): Promise<FxQuote[]>;
  /** Full history, when the provider has one. */
  getHistory?(): Promise<FxQuote[]>;
}
