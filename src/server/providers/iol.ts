import type { InstrumentRef, PriceQuote } from "./price-provider";

const BASE = "https://iol.invertironline.com";

/** "11/30/2026" (month first) -> "2026-11-30". */
function isoDate(s: string): string | null {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

/** "21,510.00" -> "21510.00". */
const plain = (s: string) => s.replace(/,/g, "");

const text = (cell: string) =>
  cell
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;/g, " ")
    .trim();

/**
 * Pure: the historical-quotes table IOL renders (date, open, high, low,
 * close, adjusted close, volumes) -> closes. Rows with no close are dropped.
 */
export function parseIolHistory(
  html: string,
): { date: string; close: string }[] {
  const out: { date: string; close: string }[] = [];
  for (const row of html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) =>
      text(c[1]),
    );
    if (cells.length < 5) continue;
    const date = isoDate(cells[0]);
    const close = Number(plain(cells[4]));
    if (date && Number.isFinite(close) && close > 0)
      out.push({ date, close: String(close) });
  }
  return out;
}

/** Pure: the internal id of a security, from its historical-data page. */
export function parseIolTitleId(html: string): string | null {
  return html.match(/idtitulo:\s*(\d+)/)?.[1] ?? null;
}

const ddmmyyyy = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Daily closes from IOL's public historical-data page, for a ticker listed on
 * BCBA (CEDEARs, bonds and ONs). Last resort for instruments the other
 * providers have no history for: it reads a web page, not a documented API,
 * so it is only used by the backfill script, never on the daily refresh.
 */
export async function iolHistory(
  i: InstrumentRef,
  symbol: string,
  today: string,
): Promise<PriceQuote[]> {
  const headers = { "User-Agent": "Mozilla/5.0" };
  const page = await fetch(
    `${BASE}/titulo/datoshistoricos?simbolo=${encodeURIComponent(symbol.toLowerCase())}&mercado=bcba`,
    { headers, cache: "no-store", signal: AbortSignal.timeout(15000) },
  );
  if (!page.ok) throw new Error(`iol ${symbol} page responded ${page.status}`);
  const id = parseIolTitleId(await page.text());
  if (!id) return [];
  const res = await fetch(`${BASE}/Titulo/DatosHistoricos`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      desdehasta: `01/01/2015 - ${ddmmyyyy(today)}`,
      idtitulo: id,
      idfrecuencias: "1",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`iol ${symbol} history responded ${res.status}`);
  return parseIolHistory(await res.text()).map((r) => ({
    instrumentId: i.id,
    date: r.date,
    close: r.close,
    currency: i.currency,
    source: "iol",
  }));
}
