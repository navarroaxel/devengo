import { describe, expect, it } from "vitest";
import { mapBrokerRows, normalizeType, type BrokerMapping } from "./broker";

const m: BrokerMapping = {
  date: "Fecha",
  type: "Tipo",
  symbol: "Ticker",
  quantity: "Cantidad",
  price: "Precio",
  fees: "Comisión",
  amount: "Importe",
  dateFormat: "dmy",
  numberFormat: "es",
};

describe("normalizeType", () => {
  it("recognises Spanish and English labels", () => {
    expect(normalizeType("Compra")).toBe("buy");
    expect(normalizeType("VENTA")).toBe("sell");
    expect(normalizeType("Stock purchase")).toBe("buy");
    expect(normalizeType("Stock sell")).toBe("sell");
    expect(normalizeType("Cobro de Renta")).toBe("coupon");
    expect(normalizeType("Amortización")).toBe("amortization");
    expect(normalizeType("Dividendos")).toBe("dividend");
    expect(normalizeType("Depósito")).toBe("deposit");
    expect(normalizeType("Extracción de fondos")).toBe("withdrawal");
    expect(normalizeType("Comisión")).toBe("fee");
    expect(normalizeType("???")).toBeNull();
  });
});

describe("mapBrokerRows", () => {
  it("maps a buy with positive numbers", () => {
    const [r] = mapBrokerRows(
      [
        {
          Fecha: "03/02/2026",
          Tipo: "Compra",
          Ticker: "al30",
          Cantidad: "1.000",
          Precio: "65,5",
          Comisión: "1,2",
          Importe: "",
        },
      ],
      m,
    );
    expect(r.errors).toEqual([]);
    expect(r.row).toMatchObject({
      type: "buy",
      symbol: "AL30",
      quantity: "1000",
      price: "65.5",
      fees: "1.2",
    });
  });

  it("uses abs of signed values (brokers export sells negative)", () => {
    const [r] = mapBrokerRows(
      [
        {
          Fecha: "03/02/2026",
          Tipo: "Venta",
          Ticker: "GGAL",
          Cantidad: "-10",
          Precio: "5000",
          Comisión: "",
          Importe: "",
        },
      ],
      m,
    );
    expect(r.row?.quantity).toBe("10");
    expect(r.row?.fees).toBe("0");
  });

  it("requires amount for coupons and flags unknown types", () => {
    const res = mapBrokerRows(
      [
        {
          Fecha: "03/02/2026",
          Tipo: "Cupón",
          Ticker: "AL30",
          Cantidad: "",
          Precio: "",
          Comisión: "",
          Importe: "30,5",
        },
        {
          Fecha: "03/02/2026",
          Tipo: "Cupón",
          Ticker: "AL30",
          Cantidad: "",
          Precio: "",
          Comisión: "",
          Importe: "",
        },
        {
          Fecha: "03/02/2026",
          Tipo: "Raro",
          Ticker: "",
          Cantidad: "",
          Precio: "",
          Comisión: "",
          Importe: "1",
        },
      ],
      m,
    );
    expect(res[0].row?.amount).toBe("30.5");
    expect(res[1].errors).toEqual(["invalidAmount"]);
    expect(res[2].errors).toEqual(["unknownType"]);
    expect(res[2].rawType).toBe("Raro");
  });

  it("deposits need no symbol", () => {
    const [r] = mapBrokerRows(
      [
        {
          Fecha: "03/02/2026",
          Tipo: "Depósito",
          Ticker: "",
          Cantidad: "",
          Precio: "",
          Comisión: "",
          Importe: "100.000",
        },
      ],
      m,
    );
    expect(r.row).toMatchObject({
      type: "deposit",
      symbol: null,
      amount: "100000",
    });
  });
});
