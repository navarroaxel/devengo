import type { Split } from "@/lib/investments/splits";
import type { ProviderSymbols } from "@/lib/investments/types";

export interface InstrumentRef {
  id: string;
  symbol: string;
  currency: string;
  providerSymbols: ProviderSymbols;
  /** Stock splits to apply to provider history (see adjustForSplits). */
  splits?: Split[];
}

export interface PriceQuote {
  instrumentId: string;
  date: string; // yyyy-MM-dd
  close: string;
  currency: string;
  source: string;
}

/** A source of closing prices. Best-effort: callers tolerate failures. */
export interface PriceProvider {
  source: string;
  supports(i: InstrumentRef): boolean;
  /** Recent closes (covers a few missed days). `today` stamps live-only feeds. */
  latest(instruments: InstrumentRef[], today: string): Promise<PriceQuote[]>;
  /** Full history for one instrument; empty if the source has none. */
  history(i: InstrumentRef): Promise<PriceQuote[]>;
}
