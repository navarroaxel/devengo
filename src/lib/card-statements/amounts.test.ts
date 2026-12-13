import { describe, expect, it } from "vitest";
import {
  amountTokens,
  isoDate,
  monthNumber,
  parseAmount,
  parseCols,
  splitColumns,
  sumStrings,
} from "./amounts";

describe("parseAmount", () => {
  it("parses Argentine formatting", () => {
    expect(parseAmount("1.234,56")).toBe("1234.56");
    expect(parseAmount("12.345.678,90")).toBe("12345678.90");
    expect(parseAmount("0,05")).toBe("0.05");
  });

  it("treats a leading or trailing minus as negative", () => {
    expect(parseAmount("-1.000,00")).toBe("-1000.00");
    expect(parseAmount("1.000,00-")).toBe("-1000.00");
  });

  it("normalises negative zero", () => {
    expect(parseAmount("-0,00")).toBe("0.00");
  });
});

describe("amountTokens", () => {
  it("finds amounts with their offsets", () => {
    const line = "COMPRA 1.500,00 10,25";
    const tokens = amountTokens(line);
    expect(tokens.map((t) => t.value)).toEqual(["1500.00", "10.25"]);
    expect(line.slice(tokens[0].start, tokens[0].end)).toBe("1.500,00");
  });

  it("ignores placeholders and numbers without two decimals", () => {
    expect(amountTokens("- -,-- 12 3,5 1.234")).toEqual([]);
  });

  it("captures a trailing minus as part of the token", () => {
    const [t] = amountTokens("PAGO 500,00-");
    expect(t.value).toBe("-500.00");
  });
});

describe("monthNumber", () => {
  it("maps Spanish month names and abbreviations, case-insensitively", () => {
    expect(monthNumber("Enero")).toBe(1);
    expect(monthNumber("DIC")).toBe(12);
    expect(monthNumber("sep")).toBe(9);
    expect(monthNumber("Set")).toBe(9);
  });

  it("returns null for unknown names", () => {
    expect(monthNumber("xyz")).toBeNull();
    expect(monthNumber("")).toBeNull();
  });
});

describe("isoDate", () => {
  it("pads month and day", () => {
    expect(isoDate(2025, 3, 7)).toBe("2025-03-07");
  });

  it("expands two-digit years to 20xx", () => {
    expect(isoDate(25, 12, 31)).toBe("2025-12-31");
  });
});

describe("sumStrings", () => {
  it("adds exactly and skips nulls", () => {
    expect(sumStrings(["0.10", null, "0.20"])).toBe("0.30");
  });

  it("returns 0.00 for empty input and handles negatives", () => {
    expect(sumStrings([])).toBe("0.00");
    expect(sumStrings(["10.00", "-10.00"])).toBe("0.00");
  });
});

describe("parseCols", () => {
  it("locates the right edge of the PESOS and DOLARES headers", () => {
    expect(parseCols("FECHA   PESOS   DOLARES")).toEqual({
      pesosEnd: 13,
      dolaresEnd: 23,
    });
  });

  it("returns null if either header is missing", () => {
    expect(parseCols("FECHA PESOS")).toBeNull();
    expect(parseCols("FECHA DOLARES")).toBeNull();
  });
});

describe("splitColumns", () => {
  const header = "DESCRIPCION                        PESOS      DOLARES";
  const cols = parseCols(header)!;

  const lineWith = (ars: string | null, usd: string | null) => {
    const chars = "SHOP".padEnd(cols.dolaresEnd).split("");
    const put = (text: string, end: number) =>
      chars.splice(end - text.length, text.length, ...text);
    if (ars) put(ars, cols.pesosEnd);
    if (usd) put(usd, cols.dolaresEnd);
    return chars.join("");
  };

  it("puts right-aligned tokens in their column", () => {
    expect(splitColumns(lineWith("1.000,00", null), cols)).toEqual({
      ars: "1000.00",
      usd: null,
    });
    expect(splitColumns(lineWith(null, "25,50"), cols)).toEqual({
      ars: null,
      usd: "25.50",
    });
    expect(splitColumns(lineWith("1.000,00", "25,50"), cols)).toEqual({
      ars: "1000.00",
      usd: "25.50",
    });
  });

  it("drops amounts quoted left of the pesos column", () => {
    const line = "PROMO 500,00 OFF".padEnd(cols.pesosEnd) + "";
    expect(splitColumns(line, cols)).toEqual({ ars: null, usd: null });
  });

  it("honours the `from` offset", () => {
    const line = lineWith("1.000,00", null);
    expect(splitColumns(line, cols, { from: cols.pesosEnd })).toEqual({
      ars: null,
      usd: null,
    });
  });
});
