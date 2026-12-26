import { afterEach, describe, expect, it, vi } from "vitest";
import { fci, normalizeFundName, parseFunds, parseListing } from "./fci";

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
// What the provider really feeds parseFunds: the body parsed by parseListing.
const wire = (r: unknown) => parseListing(JSON.stringify(r));
const want = (...names: string[]) => new Set(names.map(normalizeFundName));

describe("normalizeFundName", () => {
  it("ignores case, accents and extra spaces", () => {
    expect(normalizeFundName("  Cocos  Ahorro DÓLARES - Clase A ")).toBe(
      "cocos ahorro dolares - clase a",
    );
  });
});

describe("parseListing", () => {
  it("keeps the published digits of a unit value as a string", () => {
    expect(
      parseListing('[{"fondo":"A","vcp":326792190.12345678,"ccp":1.5}]'),
    ).toEqual([{ fondo: "A", vcp: "326792190.12345678", ccp: 1.5 }]);
  });

  it("only touches vcp, and tolerates spaces and exponents", () => {
    expect(parseListing('[{"vcp" : 1e-7,"patrimonio":42}]')).toEqual([
      { vcp: "1e-7", patrimonio: 42 },
    ]);
  });

  it("skips a row without a unit value instead of failing the listing", () => {
    const m = parseFunds(
      parseListing(
        '[{"fondo":"A","fecha":"2026-12-23","vcp":null},{"fondo":"B","fecha":"2026-12-23","vcp":2}]',
      ),
      want("A", "B"),
    );
    expect([...m.values()].map((r) => r.name)).toEqual(["B"]);
  });
});

describe("parseFunds", () => {
  it("finds a fund by name regardless of accents and case", () => {
    const m = parseFunds(wire(rows), want("cocos ahorro dolares - clase a"));
    expect([...m.values()]).toEqual([
      {
        name: "Cocos Ahorro Dólares - Clase A",
        date: "2026-12-23",
        vcp: "1096.493",
      },
    ]);
  });

  it("does not mix up share classes of the same fund", () => {
    const m = parseFunds(wire(rows), want("Cocos Ahorro Dólares - Clase B"));
    expect([...m.values()].map((r) => r.vcp)).toEqual(["1087.105"]);
  });

  it("returns nothing for funds that were not asked for", () => {
    expect(parseFunds(wire(rows), want("Other Fund")).size).toBe(0);
  });

  it("drops a zero unit value: it is a gap in the feed, not a price", () => {
    expect(parseFunds(wire(rows), want("Hole Fund")).size).toBe(0);
  });

  it("keeps the unit value as a string, without float noise", () => {
    const [r] = parseFunds(
      wire([{ fondo: "X", fecha: "2026-12-23", vcp: 32679.219 }]),
      want("X"),
    ).values();
    expect(r.vcp).toBe("32679.219");
  });

  it("throws on a payload that is not a listing", () => {
    expect(() => parseFunds(wire({ fondo: "X" }), want("X"))).toThrow();
  });
});

describe("fci provider (listings stubbed)", () => {
  const fund = (name: string, date: string, vcp: number) => ({
    fondo: name,
    fecha: date,
    vcp,
  });
  // One entry per URL; anything else is a 404, so an unexpected request fails.
  const stub = (listings: Record<string, unknown>) => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const key = url.replace(/^.*\/fci\//, "");
        calls.push(key);
        if (!(key in listings)) return new Response("", { status: 404 });
        const body = listings[key];
        // A string is the raw body, to control how numbers are written.
        return new Response(
          typeof body === "string" ? body : JSON.stringify(body),
        );
      }),
    );
    return calls;
  };
  const ref = (id: string, name: string) => ({
    id,
    symbol: id,
    currency: "USD",
    providerSymbols: { fci: name },
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stops once every fund was found, without asking the other categories", async () => {
    const calls = stub({
      "rentaFija/ultimo": [fund("Fund A", "2026-12-23", 10)],
      "rentaFija/penultimo": [fund("Fund A", "2026-12-22", 9)],
    });
    const q = await fci.latest([ref("a", "Fund A")], "2026-12-25");
    expect(q.map((x) => [x.date, x.close])).toEqual([
      ["2026-12-22", "9"],
      ["2026-12-23", "10"],
    ]);
    expect(calls).toEqual(["rentaFija/ultimo", "rentaFija/penultimo"]);
  });

  it("moves on to the next category for a fund the first one lacks", async () => {
    const calls = stub({
      "rentaFija/ultimo": [fund("Fund A", "2026-12-23", 10)],
      "rentaFija/penultimo": [],
      "mercadoDinero/ultimo": [fund("Fund B", "2026-12-23", 500)],
      "mercadoDinero/penultimo": [fund("Fund B", "2026-12-22", 499)],
    });
    const q = await fci.latest(
      [ref("a", "Fund A"), ref("b", "fund b")],
      "2026-12-25",
    );
    expect(q.filter((x) => x.instrumentId === "b").map((x) => x.close)).toEqual(
      ["499", "500"],
    );
    // Fund A had no previous value: only its latest is stored.
    expect(q.filter((x) => x.instrumentId === "a").map((x) => x.close)).toEqual(
      ["10"],
    );
    expect(calls).toEqual([
      "rentaFija/ultimo",
      "rentaFija/penultimo",
      "mercadoDinero/ultimo",
      "mercadoDinero/penultimo",
    ]);
  });

  it("keeps one value when the previous listing has the same date", async () => {
    stub({
      "rentaFija/ultimo": [fund("Fund A", "2026-12-23", 10)],
      "rentaFija/penultimo": [fund("Fund A", "2026-12-23", 10)],
    });
    const q = await fci.latest([ref("a", "Fund A")], "2026-12-25");
    expect(q).toHaveLength(1);
  });

  it("returns nothing, without failing, for a fund no category lists", async () => {
    stub(
      Object.fromEntries(
        ["rentaFija", "mercadoDinero", "rentaMixta", "rentaVariable"].flatMap(
          (c) => [
            [`${c}/ultimo`, []],
            [`${c}/penultimo`, []],
          ],
        ),
      ),
    );
    expect(await fci.latest([ref("a", "Nope")], "2026-12-25")).toEqual([]);
    expect(await fci.history(ref("a", "Nope"))).toEqual([]);
  });

  it("keeps every digit of a unit value, which a double would round", async () => {
    stub({
      "rentaFija/ultimo":
        '[{"fondo":"Fund A","fecha":"2026-12-23","vcp":326792190.12345678}]',
      "rentaFija/penultimo": "[]",
    });
    const q = await fci.latest([ref("a", "Fund A")], "2026-12-25");
    expect(q.map((x) => x.close)).toEqual(["326792190.12345678"]);
  });

  it("writes an exponent unit value as a plain decimal", async () => {
    stub({
      "rentaFija/ultimo":
        '[{"fondo":"Fund A","fecha":"2026-12-23","vcp":1.5e-7}]',
      "rentaFija/penultimo": "[]",
    });
    const q = await fci.latest([ref("a", "Fund A")], "2026-12-25");
    expect(q.map((x) => x.close)).toEqual(["0.00000015"]);
  });

  it("prices a fund that is only in the previous listing", async () => {
    stub({
      "rentaFija/ultimo": [],
      "rentaFija/penultimo": [fund("Fund A", "2026-12-22", 9)],
    });
    const q = await fci.latest([ref("a", "Fund A")], "2026-12-25");
    expect(q.map((x) => [x.date, x.close])).toEqual([["2026-12-22", "9"]]);
  });

  it("falls back on the previous value when the latest one is a zero", async () => {
    stub({
      "rentaFija/ultimo": [fund("Fund A", "2026-12-23", 0)],
      "rentaFija/penultimo": [fund("Fund A", "2026-12-22", 9)],
    });
    const q = await fci.latest([ref("a", "Fund A")], "2026-12-25");
    expect(q.map((x) => x.close)).toEqual(["9"]);
  });

  describe("when a listing fails", () => {
    const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

    it("keeps what the other listings gave", async () => {
      const log = quiet();
      stub({
        // rentaFija is down in both listings; mercadoDinero answers.
        "mercadoDinero/ultimo": [fund("Fund B", "2026-12-23", 500)],
        "mercadoDinero/penultimo": [fund("Fund B", "2026-12-22", 499)],
      });
      const q = await fci.latest([ref("b", "Fund B")], "2026-12-25");
      expect(q.map((x) => x.close)).toEqual(["499", "500"]);
      expect(log).toHaveBeenCalled();
    });

    it("keeps the latest value when only the previous listing fails", async () => {
      quiet();
      stub({ "rentaFija/ultimo": [fund("Fund A", "2026-12-23", 10)] });
      const q = await fci.latest([ref("a", "Fund A")], "2026-12-25");
      expect(q.map((x) => x.close)).toEqual(["10"]);
    });
  });

  it("fails loudly when the feed is down, so the run reports it", async () => {
    stub({});
    await expect(
      fci.latest([ref("a", "Fund A")], "2026-12-25"),
    ).rejects.toThrow(/responded 404/);
  });
});
