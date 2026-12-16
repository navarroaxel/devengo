export interface InstrumentOption {
  id: string;
  symbol: string;
  name: string;
  currency: string;
}

// Accents and case are ignored: "petroleo" finds "Petróleo".
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Whether an instrument matches what was typed. Every word has to be in the
 * symbol or the name, so "rsp" finds RSP.AR and "equal weight" finds it by
 * name when the ticker isn't remembered.
 */
export function matchesInstrument(i: InstrumentOption, query: string): boolean {
  const hay = fold(`${i.symbol} ${i.name}`);
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}
