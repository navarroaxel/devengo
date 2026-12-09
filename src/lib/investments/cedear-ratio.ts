/**
 * Parses BYMA's "CEDEARs Negociables" list (text from `pdftotext -layout`)
 * into BYMA ticker -> ratio. "60:1" means 60 CEDEARs per underlying share;
 * "1:3" means one CEDEAR is three shares, so the ratio is 1/3.
 */
export function parseCedearRatios(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of text.split("\n")) {
    // Columns are separated by runs of spaces: name, code, market, ratio.
    const cols = line.trim().split(/\s{2,}/);
    const m =
      cols.length >= 4 ? cols[cols.length - 1].match(/^(\d+):(\d+)$/) : null;
    if (!m) continue;
    const code = cols[cols.length - 3];
    const [, a, b] = m;
    if (!Number(b)) continue;
    out.set(code, Number(a) / Number(b));
  }
  return out;
}

/** Underlying shares a CEDEAR position represents (qty / ratio). */
export const equivalentShares = (qty: number, ratio: number): number =>
  qty / ratio;
