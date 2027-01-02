import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { isNexoAccount, loyaltyStatus, nexoLoyaltyOf } from "./nexo-loyalty";

// Args: NEXO value, total portfolio. The share is NEXO against the rest.
describe("loyaltyStatus", () => {
  it("picks the tier from NEXO against the rest of the portfolio", () => {
    expect(loyaltyStatus(0, 2000).tier).toBe("base");
    expect(loyaltyStatus(10, 1010).tier).toBe("silver"); // exactly 1%
    expect(loyaltyStatus(50, 1050).tier).toBe("gold"); // exactly 5%
    expect(loyaltyStatus(100, 1100).tier).toBe("platinum"); // exactly 10%
    expect(loyaltyStatus(99.99, 1099.99).tier).toBe("gold");
  });

  it("matches a real Nexo balance: 14.8% on ~5,750", () => {
    const s = loyaltyStatus("745.85", "5762.82");
    expect(s.sharePct.toNumber()).toBeCloseTo(14.87, 2);
    expect(s.tier).toBe("platinum");
  });

  it("is eligible only from the minimum balance", () => {
    expect(loyaltyStatus(200, 999.99).eligible).toBe(false);
    expect(loyaltyStatus(200, 1000).eligible).toBe(true);
  });

  it("handles an empty and a NEXO-only portfolio", () => {
    const s = loyaltyStatus(0, 0);
    expect(s.sharePct.toNumber()).toBe(0);
    expect(s.tier).toBe("base");
    expect(s.eligible).toBe(false);
    expect(loyaltyStatus(500, 500).tier).toBe("platinum");
  });

  it("computes the NEXO to add for the next tier", () => {
    // 50 against 1000 others (gold). Platinum needs 100: add 50.
    const s = loyaltyStatus(50, 1050);
    expect(s.next).toBe("platinum");
    expect(s.toNextUsd!.toNumber()).toBeCloseTo(50, 6);
    expect(loyaltyStatus(300, 2000).next).toBeNull();
    expect(loyaltyStatus(300, 2000).toNextUsd).toBeNull();
  });

  it("computes how far the value can fall before dropping a tier", () => {
    // 150 against 1000 others (platinum, needs 100): 50 of room.
    expect(loyaltyStatus(150, 1150).cushionUsd!.toNumber()).toBeCloseTo(50, 6);
    expect(loyaltyStatus(0, 2000).cushionUsd).toBeNull();
  });

  it("goes from base to silver with the NEXO still missing", () => {
    // 0 of 1000 others: silver needs 1% = 10.
    const s = loyaltyStatus(0, 1000);
    expect(s.tier).toBe("base");
    expect(s.next).toBe("silver");
    expect(s.toNextUsd!.toNumber()).toBeCloseTo(10, 6);
  });

  it("is exactly on the boundary after adding what toNextUsd says", () => {
    for (const [nx, total] of [
      [5, 1005],
      [60, 1060],
      [0, 3000],
    ]) {
      const s = loyaltyStatus(nx, total);
      const up = loyaltyStatus(
        nx + s.toNextUsd!.toNumber(),
        total + s.toNextUsd!.toNumber(),
      );
      expect(up.tier).toBe(s.next);
    }
  });

  it("drops a tier right after losing more than the cushion", () => {
    const s = loyaltyStatus(150, 1150);
    const cushion = s.cushionUsd!.toNumber();
    expect(loyaltyStatus(150 - cushion, 1150 - cushion).tier).toBe("platinum");
    expect(
      loyaltyStatus(150 - cushion - 0.01, 1150 - cushion - 0.01).tier,
    ).toBe("gold");
  });

  it("never reports a negative amount", () => {
    expect(loyaltyStatus(1, 1000).toNextUsd!.toNumber()).toBeGreaterThan(0);
    expect(loyaltyStatus(500, 1000).cushionUsd!.toNumber()).toBeGreaterThan(0);
  });

  it("keeps the tier for a portfolio under the minimum, flagged as not eligible", () => {
    const s = loyaltyStatus(50, 550);
    expect(s.tier).toBe("platinum");
    expect(s.eligible).toBe(false);
  });
});

describe("nexoLoyaltyOf", () => {
  const row = (symbol: string, v: number | null) => ({
    symbol,
    baseValue: v === null ? null : new Decimal(v),
  });
  const group = (name: string, rows: ReturnType<typeof row>[]) => ({
    accountName: name,
    types: [{ rows }],
  });

  it("reads the Nexo account, whatever its case or spaces", () => {
    const s = nexoLoyaltyOf([
      group("Bybit", [row("NEXO", 1000)]),
      group(" NEXO ", [row("NEXO", 200), row("USDT", 1800)]),
    ])!;
    expect(s.tier).toBe("platinum");
    expect(s.complete).toBe(true);
    expect(s.portfolioUsd.toNumber()).toBe(2000);
  });

  it("is null without a Nexo account", () => {
    expect(nexoLoyaltyOf([group("Bybit", [row("NEXO", 1)])])).toBeNull();
    expect(nexoLoyaltyOf([])).toBeNull();
  });

  it("is incomplete when any holding has no value, not read as zero", () => {
    // NEXO 100 against 1000 is Platinum; the unpriced 9000 would make it Silver.
    const s = nexoLoyaltyOf([
      group("Nexo", [row("NEXO", 100), row("USDT", 1000), row("XAUT", null)]),
    ])!;
    expect(s.complete).toBe(false);
    // An unpriced NEXO itself must not pass for a full valuation either.
    expect(
      nexoLoyaltyOf([group("Nexo", [row("NEXO", null), row("USDT", 1000)])])!
        .complete,
    ).toBe(false);
  });

  it("matches the account name like the holdings do", () => {
    expect(isNexoAccount("Nexo")).toBe(true);
    expect(isNexoAccount("  nexo ")).toBe(true);
    expect(isNexoAccount("Nexo Card")).toBe(false);
  });
});
