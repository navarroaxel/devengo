import { describe, expect, it } from "vitest";
import { duePayouts, periodInterest, type EarnTerms } from "./earn";

const usdt30: EarnTerms = {
  principal: "3046.84931507",
  ratePct: "17.5",
  everyDays: 30,
  compound: false,
};

describe("periodInterest", () => {
  it("matches the quoted estimates", () => {
    expect(periodInterest("3046.84931507", usdt30).toFixed(2)).toBe("43.82");
    expect(
      periodInterest("1000", {
        ...usdt30,
        ratePct: "20",
        everyDays: 90,
      }).toFixed(2),
    ).toBe("49.32");
    expect(
      periodInterest("0.04284639", { ...usdt30, ratePct: "13.5" }).toFixed(8),
    ).toBe("0.00047542");
  });
});

describe("duePayouts", () => {
  it("pays nothing before the first payout date", () => {
    const r = duePayouts(usdt30, "2026-12-31", 0, "2026-12-30");
    expect(r.payouts).toEqual([]);
    expect(r.next).toBe("2026-12-31");
  });

  it("pays on the date and advances by the term", () => {
    const r = duePayouts(usdt30, "2026-12-31", 0, "2026-12-31");
    expect(r.payouts).toEqual([
      { date: "2026-12-31", quantity: "43.82454494" },
    ]);
    expect(r.next).toBe("2027-01-30");
  });

  it("catches up on missed payouts with simple interest", () => {
    const r = duePayouts(usdt30, "2026-10-01", 0, "2026-12-15");
    expect(r.payouts.map((p) => p.date)).toEqual([
      "2026-10-01",
      "2026-10-31",
      "2026-11-30",
    ]);
    expect(new Set(r.payouts.map((p) => p.quantity)).size).toBe(1);
    expect(r.next).toBe("2026-12-30");
  });

  it("compounds daily: each payout grows the base", () => {
    const t: EarnTerms = {
      principal: "1000",
      ratePct: "15",
      everyDays: 1,
      compound: true,
    };
    const r = duePayouts(t, "2026-12-10", 0, "2026-12-12");
    expect(r.payouts.map((p) => p.quantity)).toEqual([
      "0.4109589",
      "0.41112779",
      "0.41129675",
    ]);
    // 3 days of daily compounding is slightly more than 3 simple days.
    expect(Number(r.payouts[2].quantity)).toBeGreaterThan(
      Number(r.payouts[0].quantity),
    );
  });

  it("starts the compound base from interest already paid", () => {
    const t: EarnTerms = {
      principal: "1000",
      ratePct: "15",
      everyDays: 1,
      compound: true,
    };
    const r = duePayouts(t, "2026-12-10", "10", "2026-12-10");
    expect(r.payouts[0].quantity).toBe(periodInterest("1010", t).toFixed());
  });

  it("is bounded", () => {
    const t: EarnTerms = {
      principal: "1",
      ratePct: "10",
      everyDays: 1,
      compound: false,
    };
    expect(duePayouts(t, "2000-01-01", 0, "2026-12-09").payouts.length).toBe(
      400,
    );
  });
});

describe("fixed term end date", () => {
  const nexo: EarnTerms = {
    principal: "400",
    ratePct: "9",
    everyDays: 1,
    compound: false,
  };
  it("stops after the end date and reports the term finished", () => {
    const r = duePayouts(nexo, "2027-10-06", 0, "2027-10-20", "2027-10-08");
    expect(r.payouts.map((p) => p.date)).toEqual([
      "2027-10-06",
      "2027-10-07",
      "2027-10-08",
    ]);
    expect(r.finished).toBe(true);
  });
  it("is not finished while the end date is ahead", () => {
    expect(
      duePayouts(nexo, "2027-10-06", 0, "2027-10-07", "2027-10-08").finished,
    ).toBe(false);
  });
});
