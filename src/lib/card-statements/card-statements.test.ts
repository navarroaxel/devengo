import { describe, expect, it } from "vitest";
import { parseAmount } from "./amounts";
import { detectLayout, parseStatement, reconcile } from "./index";

// All merchants and figures below are invented.

/** Right-aligns `value` so that it ends at column `end`. */
const at = (label: string, value: string, end: number) =>
  label + " ".repeat(Math.max(1, end - label.length - value.length)) + value;

const visa = [
  "    VISA TEST                       PAGINA: 1/ 1",
  "    CIERRE ACTUAL: 27 Set 21",
  "    VENCIMIENTO        SALDO $    SALDO U$S PAGO MIN.$ PAGO MIN.U$S",
  "      07 Oct 21      1.150,00      0,00       -,--         -,--",
  "  FECHA COMPROBANTE   DETALLE DE TRANSACCION" +
    " ".repeat(63) +
    "PESOS" +
    " ".repeat(15) +
    "DOLARES",
  at("                    SALDO ANTERIOR", "500,00", 110) + "          0,00",
  at("  01.09.21              SU PAGO EN PESOS", "500,00-", 110),
  at("  03.08.21   000123*  FAKE STORE         Cuota  02/06", "1.000,00", 110),
  at("  10.09.21   000456   FAKE GAMES INC USD 12,00", "12,00", 134),
  at("  11.09.21   000789   BONIF. FAKE STORE", "50,00-", 110),
  at("  27.09.21              IMPUESTO DE SELLOS    $", "200,00", 110),
  "        _________________________________",
  "        SALDO ACTUAL         $        1.150,00",
].join("\n");

describe("amounts", () => {
  it("parses Argentine formats and both sign positions", () => {
    expect(parseAmount("1.234,50")).toBe("1234.50");
    expect(parseAmount("86.156,40-")).toBe("-86156.40");
    expect(parseAmount("-250.000,00")).toBe("-250000.00");
  });
});

describe("visa", () => {
  const s = parseStatement(visa)!;
  it("detects and parses lines", () => {
    expect(detectLayout(visa)).toBe("visa");
    expect(s.closingDate).toBe("2021-09-27");
    const byDesc = Object.fromEntries(s.lines.map((l) => [l.description, l]));
    expect(byDesc["FAKE STORE"].instalment).toEqual({ n: 2, m: 6 });
    expect(byDesc["FAKE STORE"].date).toBe("2021-08-03");
    expect(byDesc["BONIF. FAKE STORE"].ars).toBe("-50.00");
    expect(byDesc["FAKE GAMES INC"].usd).toBe("12.00");
    expect(byDesc["FAKE GAMES INC"].ars).toBeNull();
    expect(byDesc["IMPUESTO DE SELLOS"].ars).toBe("200.00");
    expect(s.lines.filter((l) => l.kind === "payment")).toHaveLength(1);
  });
  it("reconciles the balance equation", () => {
    // 500 - 500 + 1000 - 50 + 200 = 1150 ARS; USD closing is 0 so a stray USD
    // purchase must be flagged.
    const mm = reconcile(s);
    expect(mm.map((m) => m.name)).toEqual(["USD balance"]);
    expect(mm[0].difference).toBe("12.00");
  });
});

const mc = [
  "Estado de cuenta al:     26-mar.-26      Saldo actual: $   300,00",
  at("RESUMEN CONSOLIDADO", "PESOS", 148) + "                        DOLARES",
  at("                SALDO ANTERIOR", "100,00", 149) + "      0,00",
  at("05-mar.-26   PAGO CAJERO/INTERNET   -100,00", "-100,00", 149),
  at("                SALDO PENDIENTE", "0,00", 149) + "      0,00",
  at("                TOTAL CONSUMOS DEL MES", "288,00", 149) + "      0,00",
  at("                    SUBTOTAL", "288,00", 149),
  at("                IMPUESTO DE SELLOS", "12,00", 149),
  at("                SALDO ACTUAL", "300,00", 149),
  "DETALLES DEL MES",
  "FECHA" +
    " ".repeat(110) +
    "NRO CUPON" +
    " ".repeat(30) +
    "PESOS" +
    "                DOLARES",
  "                  COMPRAS DEL MES",
  at("18-mar.-26     FAKE SUPERMARKET        01234", "", 130) +
    at("", "88,00", 44),
  at("19-mar.-26     FAKE TRAVEL(USA,USD,   9,50)    05555", "", 130),
  "                  CUOTAS DEL MES",
  at("14-feb.-26     FAKE SHOP     02/06     07035", "", 130) +
    at("", "200,00", 44),
  "                       TOTAL TITULAR   FAKE PERSON" +
    "                              288,00     0,00",
].join("\n");

describe("mastercard", () => {
  it("parses details, instalments and fee rows", () => {
    expect(detectLayout(mc)).toBe("mastercard");
    const s = parseStatement(mc)!;
    expect(s.closingDate).toBe("2026-03-26");
    const shop = s.lines.find((l) => l.description === "FAKE SHOP")!;
    expect(shop.instalment).toEqual({ n: 2, m: 6 });
    expect(shop.reference).toBe("07035");
    expect(
      s.lines.find((l) => l.description === "IMPUESTO DE SELLOS")!.ars,
    ).toBe("12.00");
    expect(s.lines.some((l) => /PAGO/.test(l.description))).toBe(false);
  });
});

const mp = [
  "Este es tu resumen de agosto            Tarjeta de crédito",
  "   Total a pagar                          Fecha de cierre",
  "   $ 23.009 87                            1 de agosto",
  "DETALLE DE MOVIMIENTOS",
  "    Consumos",
  " Fecha      Descripción                 Cuota    Operación     Pesos   Dólares",
  " 18/jul     FAKE ONLINE SHOP                      734054    $ 3.009,87",
  " 27/jul     FAKE FUEL      01/03                  746964    $ 20.000,00",
  " 02/ago     FAKE GAMES                            746965    US$ 5,00",
  " Subtotal                                         $ 23.009,87   US$ 5,00",
  " Total a pagar                                    $ 23.009,87   US$ 5,00",
].join("\n");

describe("mercadopago", () => {
  it("infers the year from the hint and reconciles totals", () => {
    const s = parseStatement(mp, { yearHint: 2026 })!;
    expect(s.closingDate).toBe("2026-08-01");
    expect(s.lines.map((l) => l.date)).toEqual([
      "2026-07-18",
      "2026-07-27",
      "2026-08-02",
    ]);
    expect(s.lines[1].instalment).toEqual({ n: 1, m: 3 });
    expect(s.lines[2].usd).toBe("5.00");
    expect(reconcile(s)).toEqual([]);
  });
});

describe("detect", () => {
  it("ignores annual summaries", () => {
    expect(
      detectLayout("Resumen Anual MASTERCARD 2020\nTotal de Consumos"),
    ).toBe(null);
  });
});
