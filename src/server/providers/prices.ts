import { coingecko } from "./coingecko";
import { data912 } from "./data912";
import { fci } from "./fci";
import type { PriceProvider } from "./price-provider";
import { yahoo } from "./yahoo";

export const PRICE_PROVIDERS: PriceProvider[] = [
  data912,
  yahoo,
  coingecko,
  fci,
];
