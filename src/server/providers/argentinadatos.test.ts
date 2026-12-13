import { describe, expect, it } from "vitest";
import { parseCountryRisk } from "./argentinadatos";

describe("parseCountryRisk", () => {
  it("returns null for an empty series", () => {
    expect(parseCountryRisk([])).toBeNull();
  });

  it("has no previous reading for a single point", () => {
    expect(parseCountryRisk([{ fecha: "2025-03-10", valor: 700 }])).toEqual({
      date: "2025-03-10",
      points: 700,
      previous: null,
    });
  });

  it("sorts by date, so input order does not matter", () => {
    expect(
      parseCountryRisk([
        { fecha: "2025-03-12", valor: 650 },
        { fecha: "2025-03-10", valor: 700 },
        { fecha: "2025-03-11", valor: 680 },
      ]),
    ).toEqual({ date: "2025-03-12", points: 650, previous: 680 });
  });

  it("does not mutate its input", () => {
    const rows = [
      { fecha: "2025-03-12", valor: 1 },
      { fecha: "2025-03-10", valor: 2 },
    ];
    parseCountryRisk(rows);
    expect(rows[0].fecha).toBe("2025-03-12");
  });

  it("throws on malformed rows", () => {
    expect(() => parseCountryRisk([{ fecha: "x" }])).toThrow();
  });
});
