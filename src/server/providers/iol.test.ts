import { describe, expect, it } from "vitest";
import { parseIolHistory, parseIolTitleId } from "./iol";

const row = (cells: string[]) =>
  `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;

const table = `<table><tr><th>Fecha Cotizaci&oacute;n</th><th>Apertura</th></tr>
${row(["11/30/2026", "21,510.00", "21,610.00", "21,260.00", "21,510.00", "21,510.00", "13,063,918,300.00", "610,483.00"])}
${row(["9/5/2026", "20,700.00", "20,720.00", "20,540.00", "20,580.50", "20,580.50", "7,684,733,100.00", "372,312.00"])}
${row(["9/4/2026", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00"])}
</table>`;

describe("parseIolHistory", () => {
  it("reads the close, with US dates and thousands separators", () => {
    expect(parseIolHistory(table)).toEqual([
      { date: "2026-11-30", close: "21510" },
      { date: "2026-09-05", close: "20580.5" },
    ]);
  });

  it("is empty when there is no table", () => {
    expect(parseIolHistory("<p>sin datos</p>")).toEqual([]);
  });
});

describe("parseIolTitleId", () => {
  it("finds the id the page posts with", () => {
    expect(parseIolTitleId("data: {\n idtitulo: 110178,\n}")).toBe("110178");
    expect(parseIolTitleId("<html></html>")).toBeNull();
  });
});
