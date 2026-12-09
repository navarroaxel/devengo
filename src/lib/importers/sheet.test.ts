import { describe, expect, it } from "vitest";
import {
  guessMapping,
  mapSheetRows,
  parseDate,
  type SheetMapping,
} from "./sheet";

const base: SheetMapping = {
  date: "Fecha",
  amount: "Monto",
  description: "Detalle",
  category: "Categoría",
  dateFormat: "dmy",
  numberFormat: "es",
  amountMode: "expenses_positive",
};

describe("parseDate", () => {
  it("handles formats and validates", () => {
    expect(parseDate("05/03/2024", "dmy")).toBe("2024-03-05");
    expect(parseDate("03/05/2024", "mdy")).toBe("2024-03-05");
    expect(parseDate("2024-03-05", "ymd")).toBe("2024-03-05");
    expect(parseDate("5/3/24", "dmy")).toBe("2024-03-05");
    expect(parseDate("31/02/2024", "dmy")).toBeNull();
    expect(parseDate("hola", "dmy")).toBeNull();
  });
});

describe("mapSheetRows", () => {
  it("treats positives as expenses in expenses_positive mode", () => {
    const [r] = mapSheetRows(
      [
        {
          Fecha: "01/02/2024",
          Monto: "1.500,50",
          Detalle: "Super",
          Categoría: "Comida",
        },
      ],
      base,
    );
    expect(r.errors).toEqual([]);
    expect(r.row).toMatchObject({
      date: "2024-02-01",
      amount: "-1500.5",
      categoryName: "Comida",
    });
  });

  it("keeps sign in signed mode", () => {
    const [r] = mapSheetRows(
      [{ Fecha: "01/02/2024", Monto: "-10", Detalle: "", Categoría: "" }],
      { ...base, amountMode: "signed" },
    );
    expect(r.row?.amount).toBe("-10");
    expect(r.row?.categoryName).toBeNull();
  });

  it("uses the income column when filled", () => {
    const [r] = mapSheetRows(
      [
        {
          Fecha: "01/02/2024",
          Monto: "",
          Ingreso: "2.000",
          Detalle: "",
          Categoría: "",
        },
      ],
      { ...base, incomeAmount: "Ingreso" },
    );
    expect(r.row?.amount).toBe("2000");
  });

  it("reports errors and skips blank rows", () => {
    const res = mapSheetRows(
      [
        { Fecha: "xx", Monto: "abc", Detalle: "", Categoría: "" },
        { Fecha: "", Monto: "", Detalle: "", Categoría: "" },
      ],
      base,
    );
    expect(res).toHaveLength(1);
    expect(res[0].errors).toEqual(["invalidDate", "invalidAmount"]);
    expect(res[0].line).toBe(1);
  });
});

describe("guessMapping", () => {
  it("matches Spanish headers", () => {
    expect(
      guessMapping(["Fecha", "Importe", "Concepto", "Rubro", "Moneda"]),
    ).toEqual({
      date: "Fecha",
      amount: "Importe",
      description: "Concepto",
      category: "Rubro",
      currency: "Moneda",
    });
  });
});
