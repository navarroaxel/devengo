import { describe, expect, it } from "vitest";
import { normalizeFundName, parseFunds } from "./fci";

const rows = [
  {
    fondo: "Cocos Ahorro Dólares - Clase A",
    horizonte: "corto",
    fecha: "2026-12-23",
    vcp: 1096.493,
    ccp: 284042481.2,
    patrimonio: 311450503.67,
  },
  {
    fondo: "Cocos Ahorro Dólares - Clase B",
    fecha: "2026-12-23",
    vcp: 1087.105,
  },
  { fondo: "Hole Fund", fecha: "2026-12-23", vcp: 0 },
];
const want = (...names: string[]) => new Set(names.map(normalizeFundName));

describe("normalizeFundName", () => {
  it("ignores case, accents and extra spaces", () => {
    expect(normalizeFundName("  Cocos  Ahorro DÓLARES - Clase A ")).toBe(
      "cocos ahorro dolares - clase a",
    );
  });
});

describe("parseFunds", () => {
  it("finds a fund by name regardless of accents and case", () => {
    const m = parseFunds(rows, want("cocos ahorro dolares - clase a"));
    expect([...m.values()]).toEqual([
      {
        name: "Cocos Ahorro Dólares - Clase A",
        date: "2026-12-23",
        vcp: "1096.493",
      },
    ]);
  });

  it("does not mix up share classes of the same fund", () => {
    const m = parseFunds(rows, want("Cocos Ahorro Dólares - Clase B"));
    expect([...m.values()].map((r) => r.vcp)).toEqual(["1087.105"]);
  });

  it("returns nothing for funds that were not asked for", () => {
    expect(parseFunds(rows, want("Other Fund")).size).toBe(0);
  });

  it("drops a zero unit value: it is a gap in the feed, not a price", () => {
    expect(parseFunds(rows, want("Hole Fund")).size).toBe(0);
  });

  it("keeps the unit value as a string, without float noise", () => {
    const [r] = parseFunds(
      [{ fondo: "X", fecha: "2026-12-23", vcp: 32679.219 }],
      want("X"),
    ).values();
    expect(r.vcp).toBe("32679.219");
  });

  it("throws on a payload that is not a listing", () => {
    expect(() => parseFunds({ fondo: "X" }, want("X"))).toThrow();
  });
});
