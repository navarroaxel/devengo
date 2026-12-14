import { describe, expect, it } from "vitest";
import {
  caretAfter,
  formatPlain,
  normalisedCaret,
  resolveEdit,
  separatorsFor,
  significantBefore,
  splicePaste,
  toPlain,
  toPlainFromPaste,
} from "./amount-mask";

const es = separatorsFor("es");
const en = separatorsFor("en");

describe("separatorsFor", () => {
  it("reads the locale's marks", () => {
    expect(es).toEqual({ group: ".", decimal: "," });
    expect(en).toEqual({ group: ",", decimal: "." });
  });
});

describe("formatPlain", () => {
  it("groups thousands even for four digits", () => {
    expect(formatPlain("1234", es)).toBe("1.234");
    expect(formatPlain("1234567", es)).toBe("1.234.567");
    expect(formatPlain("1234567", en)).toBe("1,234,567");
  });
  it("keeps decimals and a trailing mark", () => {
    expect(formatPlain("1234567.5", es)).toBe("1.234.567,5");
    expect(formatPlain("12.", es)).toBe("12,");
    expect(formatPlain("0.00012345", en)).toBe("0.00012345");
  });
  it("accepts a comma decimal from older stored values", () => {
    expect(formatPlain("1234,5", es)).toBe("1.234,5");
  });
  it("shows nothing for empty or junk", () => {
    expect(formatPlain("", es)).toBe("");
    expect(formatPlain("abc", es)).toBe("");
  });
});

describe("toPlain", () => {
  it("drops group marks and letters", () => {
    expect(toPlain("1.234.567,5", es)).toBe("1234567.5");
    expect(toPlain("1,234,567.5", en)).toBe("1234567.5");
    expect(toPlain("12a3", es)).toBe("123");
  });
  it("keeps the first decimal mark only", () => {
    expect(toPlain("1,2,3", es)).toBe("1.23");
  });
  it("starts a fraction with a lone mark and strips leading zeros", () => {
    expect(toPlain(",", es)).toBe("0.");
    expect(toPlain("007", es)).toBe("7");
    expect(toPlain("0", es)).toBe("0");
    expect(toPlain("0,5", es)).toBe("0.5");
  });
  it("caps decimals at 8", () => {
    expect(toPlain("1,123456789", es)).toBe("1.12345678");
  });
  it("is empty for nothing usable", () => {
    expect(toPlain("", es)).toBe("");
    expect(toPlain("-", es)).toBe("");
  });
});

describe("toPlainFromPaste", () => {
  it("reads a foreign decimal point instead of swallowing it", () => {
    expect(toPlainFromPaste("1234.56", es)).toBe("1234.56");
    expect(toPlainFromPaste("1234,56", en)).toBe("1234.56");
    expect(toPlainFromPaste("0.5", es)).toBe("0.5");
  });
  it("treats three digits after the mark as a thousand group", () => {
    expect(toPlainFromPaste("1.234", es)).toBe("1234");
    expect(toPlainFromPaste("1,234", en)).toBe("1234");
  });
  it("leaves already formatted text alone", () => {
    expect(toPlainFromPaste("1.234.567,5", es)).toBe("1234567.5");
    expect(toPlainFromPaste("$ 1.234,50", es)).toBe("1234.50");
  });
});

describe("caret", () => {
  it("counts only digits and the decimal mark", () => {
    expect(significantBefore("1.234,5", 4, es)).toBe(3);
    expect(significantBefore("1.234,5", 6, es)).toBe(5);
  });
  it("lands after the same meaningful characters in the new text", () => {
    // typing the 4th digit of 123 -> "1.234": caret after 4 digits is the end
    expect(caretAfter("1.234", 4, es)).toBe(5);
    expect(caretAfter("1.234", 1, es)).toBe(1);
    expect(caretAfter("1.234", 0, es)).toBe(0);
    expect(caretAfter("1.234", 99, es)).toBe(5);
  });
});

describe("splicePaste", () => {
  it("replaces the selection with the pasted amount", () => {
    expect(splicePaste("", 0, 0, "1234.56", es)).toEqual({
      plain: "1234.56",
      caret: 7,
    });
    expect(splicePaste("1.234", 0, 5, "99", es).plain).toBe("99");
  });
  it("inserts in the middle and ignores a second decimal mark", () => {
    expect(splicePaste("1.234", 2, 2, "5", es).plain).toBe("15234");
    expect(splicePaste("12,5", 4, 4, "1,5", es).plain).toBe("12.515");
  });
});

describe("splicePaste keeps the pasted zeros", () => {
  it("pastes 05 after 12,3 as 12,305", () => {
    expect(splicePaste("12,3", 4, 4, "05", es).plain).toBe("12.305");
  });
  it("still drops the leading zeros of the whole number", () => {
    expect(splicePaste("", 0, 0, "007", es).plain).toBe("7");
  });
});

describe("resolveEdit", () => {
  it("types a digit and keeps the caret after it", () => {
    expect(resolveEdit("1234", "19.234", 2, "insertText", es)).toEqual({
      plain: "19234",
      caret: 2,
    });
  });
  it("forward Delete before a group mark removes the next digit", () => {
    // "1|.234" -> the browser leaves "1234" with the caret still at 1
    expect(resolveEdit("1234", "1234", 1, "deleteContentForward", es)).toEqual({
      plain: "134",
      caret: 1,
    });
  });
  it("Backspace after a group mark removes the digit before it", () => {
    // "1.|234" -> "1234", caret 1
    expect(resolveEdit("1234", "1234", 1, "deleteContentBackward", es)).toEqual(
      { plain: "234", caret: 0 },
    );
  });
  it("deleting a real digit is left to the plain re-parse", () => {
    expect(resolveEdit("1234", "1.24", 3, "deleteContentBackward", es)).toEqual(
      { plain: "124", caret: 2 },
    );
  });
  it("ignores a decimal mark typed when one already exists", () => {
    // "12,34" with a "," typed between 1 and 2
    expect(resolveEdit("12.34", "1,2,34", 2, "insertText", es)).toEqual({
      plain: "12.34",
      caret: 1,
    });
  });
  it("puts the caret after the comma when starting with the decimal mark", () => {
    expect(resolveEdit("", ",", 1, "insertText", es)).toEqual({
      plain: "0.",
      caret: 2,
    });
    expect(caretAfter("0,", 2, es)).toBe(2);
  });
});

describe("paste and caret regressions from review", () => {
  it("pastes a fragment without an integer part after existing digits", () => {
    expect(splicePaste("12", 2, 2, ",5", es).plain).toBe("12.5");
    expect(splicePaste("12", 2, 2, ".5", en).plain).toBe("12.5");
  });
  it("still reads a lone fragment as 0.5", () => {
    expect(splicePaste("", 0, 0, ",5", es).plain).toBe("0.5");
  });
  it("drops a pasted decimal mark when one stays outside the selection", () => {
    expect(splicePaste("12,34", 1, 1, ",5", es).plain).toBe("152.34");
  });
  it("keeps the zero of a fragment pasted into the decimals", () => {
    expect(splicePaste("12,3", 4, 4, "05", es).plain).toBe("12.305");
  });
  it("places the caret after the surviving digits when zeros are dropped", () => {
    // 007 pasted before 5 reads 75, caret after the 7
    const r = splicePaste("5", 0, 0, "007", es);
    expect(r.plain).toBe("75");
    expect(r.caret).toBe(1);
    // a 0 typed before 1.234 disappears and the caret stays at the start
    expect(resolveEdit("1234", "01.234", 1, "insertText", es)).toEqual({
      plain: "1234",
      caret: 0,
    });
  });
  it("counts the zero added in front of a lone decimal mark", () => {
    expect(normalisedCaret(",5", 1, es)).toBe(2);
    expect(normalisedCaret(",5", 0, es)).toBe(0);
  });
  it("types before the comma in 0,5 and keeps the caret before it", () => {
    // 0,5 with a 1 typed right before the comma -> 1,5, caret after the 1
    expect(resolveEdit("0.5", "01,5", 2, "insertText", es)).toEqual({
      plain: "1.5",
      caret: 1,
    });
  });
});
