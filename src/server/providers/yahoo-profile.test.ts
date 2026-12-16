import { describe, expect, it } from "vitest";
import { parseYahooProfile } from "./yahoo";

const chart = (meta: Record<string, unknown>) => ({
  chart: { result: [{ meta }] },
});

describe("parseYahooProfile", () => {
  it("reads an ETF's name, type, exchange and currency", () => {
    expect(
      parseYahooProfile(
        chart({
          instrumentType: "ETF",
          fullExchangeName: "NYSEArca",
          longName: "Invesco S&P 500 Equal Weight ETF",
          currency: "USD",
        }),
      ),
    ).toEqual({
      name: "Invesco S&P 500 Equal Weight ETF",
      type: "etf",
      market: "NYSEARCA",
      currency: "USD",
    });
  });

  it("maps equities to stock and falls back to the short name", () => {
    expect(
      parseYahooProfile(
        chart({
          instrumentType: "EQUITY",
          fullExchangeName: "Nasdaq",
          shortName: "Apple Inc.",
          currency: "USD",
        }),
      ),
    ).toMatchObject({ type: "stock", market: "NASDAQ", name: "Apple Inc." });
  });

  it("is null for anything that isn't a stock or ETF, or has no result", () => {
    expect(
      parseYahooProfile(
        chart({
          instrumentType: "CRYPTOCURRENCY",
          longName: "x",
          currency: "USD",
        }),
      ),
    ).toBeNull();
    expect(parseYahooProfile({ chart: { result: null } })).toBeNull();
  });
});
