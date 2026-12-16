import { describe, expect, it } from "vitest";
import { matchesInstrument } from "./instrument-search";

const rsp = {
  id: "1",
  symbol: "RSP.AR",
  name: "Invesco S&P 500 Equal Weight (CEDEAR)",
  currency: "ARS",
};
const ypf = { id: "2", symbol: "YPFD", name: "YPF Petróleo", currency: "ARS" };

describe("matchesInstrument", () => {
  it("matches part of the symbol in any case", () => {
    expect(matchesInstrument(rsp, "rsp")).toBe(true);
    expect(matchesInstrument(rsp, "SP.A")).toBe(true);
    expect(matchesInstrument(ypf, "rsp")).toBe(false);
  });

  it("matches words of the name in any order, ignoring accents", () => {
    expect(matchesInstrument(rsp, "weight equal")).toBe(true);
    expect(matchesInstrument(ypf, "petroleo")).toBe(true);
    expect(matchesInstrument(rsp, "equal gold")).toBe(false);
  });

  it("matches everything for an empty query", () => {
    expect(matchesInstrument(rsp, "  ")).toBe(true);
  });
});
