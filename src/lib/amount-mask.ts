/**
 * Thousands mask for amount inputs. The field shows "1.234.567,5" (locale
 * separators) but the value everyone else sees is the plain "1234567.5", so
 * schemas, actions and importers stay untouched.
 */
export interface Separators {
  group: string;
  decimal: string;
}

/** Decimals the schemas accept (numeric(20,8)). */
export const MAX_DECIMALS = 8;

export function separatorsFor(locale: string): Separators {
  const parts = new Intl.NumberFormat(locale).formatToParts(1234567.5);
  return {
    group: parts.find((p) => p.type === "group")?.value ?? ",",
    decimal: parts.find((p) => p.type === "decimal")?.value ?? ".",
  };
}

/**
 * Typed (or pasted) text -> plain "1234.5". Only digits and the locale's
 * decimal mark count; the group mark and anything else is dropped, so
 * re-typing inside an already formatted value just works. A trailing mark
 * is kept ("12." while the user is still typing the decimals).
 */
export function toPlain(typed: string, seps: Separators): string {
  let int = "";
  let frac: string | null = null;
  for (const ch of typed) {
    if (ch >= "0" && ch <= "9") {
      if (frac === null) int += ch;
      else if (frac.length < MAX_DECIMALS) frac += ch;
    } else if (ch === seps.decimal && frac === null) frac = "";
  }
  int = int.replace(/^0+(?=\d)/, "");
  if (frac === null) return int;
  return `${int || "0"}.${frac}`;
}

/**
 * Pasted text. A paste carries no keystrokes to tell a group mark from a
 * decimal, so "1234.56" in a Spanish field (one stray "." followed by one,
 * two or four+ digits) is read as a decimal instead of being swallowed as
 * 123456. "1.234" stays a thousand: three digits is how groups look.
 */
export function toPlainFromPaste(pasted: string, seps: Separators): string {
  const other = seps.decimal === "." ? "," : ".";
  const text = pasted.trim();
  const marks = text.split(other).length - 1;
  if (marks === 1 && !text.includes(seps.decimal)) {
    const after = text.slice(text.indexOf(other) + 1);
    if (/^\d+$/.test(after) && after.length !== 3) {
      return toPlain(text.replace(other, seps.decimal), seps);
    }
  }
  return toPlain(text, seps);
}

/** Plain "1234567.5" (or a "1234567,5" typed before the mask existed) -> display. */
export function formatPlain(plain: string, seps: Separators): string {
  const p = toPlain(plain.replace(",", "."), { group: ",", decimal: "." });
  if (!p) return "";
  const [int, frac] = p.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, seps.group);
  return frac === undefined ? grouped : `${grouped}${seps.decimal}${frac}`;
}

/** Characters that carry meaning (digits and the decimal mark) in text[0, end). */
export function significantBefore(
  text: string,
  end: number,
  seps: Separators,
): number {
  let n = 0;
  for (const ch of text.slice(0, end))
    if ((ch >= "0" && ch <= "9") || ch === seps.decimal) n++;
  return n;
}

/** Where the caret goes in `formatted` so it sits after the same `n` meaningful characters. */
export function caretAfter(
  formatted: string,
  n: number,
  seps: Separators,
): number {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    const ch = formatted[i];
    if ((ch >= "0" && ch <= "9") || ch === seps.decimal) seen++;
    if (seen === n) return i + 1;
  }
  return formatted.length;
}

/**
 * Pasting over the selection [from, to) of the field's current text. Returns
 * the plain result and how many meaningful characters end up before the caret.
 */
export function splicePaste(
  current: string,
  from: number,
  to: number,
  pasted: string,
  seps: Separators,
): { plain: string; caret: number } {
  const inLocale = (plain: string) => plain.replace(".", seps.decimal);
  const head =
    inLocale(toPlain(current.slice(0, from), seps)) +
    inLocale(toPlainFromPaste(pasted, seps));
  const text = head + current.slice(to);
  return {
    plain: toPlain(text, seps),
    caret: significantBefore(head, head.length, seps),
  };
}
