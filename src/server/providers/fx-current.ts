import { decentralike } from "./decentralike";
import { dolarApi } from "./dolarapi";
import type { FxQuote } from "./fx-provider";

// Tried in order; the first one returning quotes wins.
const CHAIN = [
  { name: "dolarapi", provider: dolarApi },
  { name: "decentralike", provider: decentralike },
];

export async function getCurrentFx(today: string): Promise<FxQuote[]> {
  const errors: string[] = [];
  for (const { name, provider } of CHAIN) {
    try {
      const quotes = await provider.getCurrent(today);
      if (quotes.length) return quotes;
      errors.push(`${name}: empty`);
    } catch (e) {
      errors.push(`${name}: ${(e as Error).message}`);
    }
  }
  throw new Error(`all FX providers failed (${errors.join("; ")})`);
}
