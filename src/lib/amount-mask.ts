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
 * `keepZeros` is for fragments that will be spliced into a larger number.
 */
export function toPlain(
  typed: string,
  seps: Separators,
  keepZeros = false,
): string {
  let int = "";
  let frac: string | null = null;
  for (const ch of typed) {
    if (ch >= "0" && ch <= "9") {
      if (frac === null) int += ch;
      else if (frac.length < MAX_DECIMALS) frac += ch;
    } else if (ch === seps.decimal && frac === null) frac = "";
  }
  // Leading zeros (and the "0" of ".5") only matter once the whole number is
  // assembled, so a fragment spliced into one must not gain or lose any.
  if (!keepZeros) int = int.replace(/^0+(?=\d)/, "");
  if (frac === null) return int;
  return `${keepZeros ? int : int || "0"}.${frac}`;
}

/**
 * Pasted text. A paste carries no keystrokes to tell a group mark from a
 * decimal, so "1234.56" in a Spanish field (one stray "." followed by one,
 * two or four+ digits) is read as a decimal instead of being swallowed as
 * 123456. "1.234" stays a thousand: three digits is how groups look.
 */
export function toPlainFromPaste(
  pasted: string,
  seps: Separators,
  keepZeros = false,
): string {
  const other = seps.decimal === "." ? "," : ".";
  const text = pasted.trim();
  const marks = text.split(other).length - 1;
  if (marks === 1 && !text.includes(seps.decimal)) {
    const after = text.slice(text.indexOf(other) + 1);
    if (/^\d+$/.test(after) && after.length !== 3) {
      return toPlain(text.replace(other, seps.decimal), seps, keepZeros);
    }
  }
  return toPlain(text, seps, keepZeros);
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
 * Meaningful characters before `pos` in the text as it will read once the
 * whole value is normalised: the leading zeros that normalisation drops and
 * the "0" it adds in front of a lone decimal mark are accounted for, so the
 * caret lands after the same digit the user was working on.
 */
export function normalisedCaret(
  text: string,
  pos: number,
  seps: Separators,
): number {
  let int = "";
  let frac: string | null = null;
  let before = 0;
  let intBefore = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    let kept = false;
    if (ch >= "0" && ch <= "9") {
      if (frac === null) {
        int += ch;
        kept = true;
        if (i < pos) intBefore++;
      } else if (frac.length < MAX_DECIMALS) {
        frac += ch;
        kept = true;
      }
    } else if (ch === seps.decimal && frac === null) {
      frac = "";
      kept = true;
    }
    if (kept && i < pos) before++;
  }
  const stripped = int.length - int.replace(/^0+(?=\d)/, "").length;
  const addedZero = int === "" && frac !== null && before >= 1 ? 1 : 0;
  return before - Math.min(stripped, intBefore) + addedZero;
}

/**
 * Pasting over the selection [from, to) of the field's current text. Returns
 * the plain result and how many meaningful characters end up before the caret.
 * Fragments are spliced as they are and normalised once, as a whole, so that
 * ",5" after 12 is 12,5 and "05" inside the decimals keeps its zero. A decimal
 * mark that survives outside the selection wins: pasted marks are dropped.
 */
export function splicePaste(
  current: string,
  from: number,
  to: number,
  pasted: string,
  seps: Separators,
): { plain: string; caret: number } {
  const inLocale = (plain: string) => plain.replace(".", seps.decimal);
  const outside = current.slice(0, from) + current.slice(to);
  let fragment = toPlainFromPaste(pasted, seps, true);
  if (outside.includes(seps.decimal)) fragment = fragment.replace(".", "");
  const head =
    inLocale(toPlain(current.slice(0, from), seps, true)) + inLocale(fragment);
  const text = head + current.slice(to);
  return {
    plain: toPlain(text, seps),
    caret: normalisedCaret(text, head.length, seps),
  };
}

const PLAIN: Separators = { group: ",", decimal: "." };

/**
 * One edit of the field: what the browser left in the box after a keystroke.
 * Returns the plain value and how many meaningful characters sit before the
 * caret. Three cases the plain re-parse alone gets wrong:
 * - a decimal mark typed when one already exists is ignored (not re-parsed as
 *   the first one, which would shift the digits),
 * - deleting a group mark changes no digit, so the digit next to it goes
 *   instead of the caret getting stuck,
 * - the caret is mapped through the normalised text, so a leading "," that
 *   became "0," keeps the caret after the comma.
 */
export function resolveEdit(
  current: string,
  typed: string,
  caretPos: number,
  inputType: string | undefined,
  seps: Separators,
): { plain: string; caret: number } {
  let text = typed;
  let pos = caretPos;
  const marks = [...text].filter((c) => c === seps.decimal).length;
  if (marks > 1 && text[pos - 1] === seps.decimal) {
    text = text.slice(0, pos - 1) + text.slice(pos);
    pos -= 1;
  }
  let plain = toPlain(text, seps);
  let caret = normalisedCaret(text, pos, seps);
  if (plain === current) {
    if (inputType === "deleteContentBackward" && caret > 0) {
      plain = current.slice(0, caret - 1) + current.slice(caret);
      caret -= 1;
    } else if (inputType === "deleteContentForward" && caret < current.length) {
      plain = current.slice(0, caret) + current.slice(caret + 1);
    }
    plain = toPlain(plain, PLAIN);
  }
  return { plain, caret };
}
