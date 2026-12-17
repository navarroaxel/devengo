import { describe, expect, it } from "vitest";
import { committedByMonth, installmentPlans } from "./installments";

const c = (date: string, description: string, amount = "-1000") => ({
  date,
  description,
  amount,
  currency: "ARS",
  account: "Visa",
});

describe("installmentPlans", () => {
  it("projects what is left from the latest instalment charged", () => {
    const [p, ...rest] = installmentPlans(
      [c("2024-01-10", "SHOP (1/6)"), c("2024-02-28", "SHOP (2/6)")],
      "2024-03",
    );
    expect(rest).toEqual([]);
    expect(p).toMatchObject({
      account: "Visa",
      description: "SHOP",
      paid: 2,
      total: 6,
      lastMonth: "2024-02",
      pending: ["2024-03", "2024-04", "2024-05", "2024-06"],
    });
    expect(p.amount.toNumber()).toBe(1000);
  });

  it("drops instalments whose month has passed and plans that are over", () => {
    const plans = installmentPlans(
      [
        c("2024-01-10", "OLD (1/3)"), // 02 and 03 would be pending
        c("2023-06-10", "DONE (2/3)"), // ended 2023-07
        c("2024-02-10", "PAID (3/3)"),
      ],
      "2024-03",
    );
    expect(plans.map((p) => [p.description, p.pending])).toEqual([
      ["OLD", ["2024-03"]],
    ]);
  });

  it("keeps two equal purchases apart", () => {
    const plans = installmentPlans(
      [c("2024-02-05", "SHOP (1/3)"), c("2024-02-20", "SHOP (1/3)")],
      "2024-03",
    );
    expect(plans).toHaveLength(2);
  });

  it("ignores charges that are not instalments", () => {
    expect(
      installmentPlans(
        [
          c("2024-02-05", "SHOP"),
          c("2024-02-05", "SHOP (1/1)"),
          c("2024-02-05", "SHOP (7/6)"),
          c("2024-02-05", "PHONE (011) 4444"),
        ],
        "2024-03",
      ),
    ).toEqual([]);
  });
});

describe("committedByMonth", () => {
  it("adds up the instalments of each month per currency", () => {
    const plans = installmentPlans(
      [
        c("2024-02-05", "A (1/3)", "-100"),
        c("2024-02-05", "B (2/3)", "-50"),
        { ...c("2024-02-05", "C (1/2)", "-20"), currency: "USD" },
      ],
      "2024-03",
    );
    const months = committedByMonth(plans);
    expect(months.map((m) => [m.month, m.count])).toEqual([
      ["2024-03", 3],
      ["2024-04", 1],
    ]);
    expect(months[0].totals.get("ARS")?.toNumber()).toBe(150);
    expect(months[0].totals.get("USD")?.toNumber()).toBe(20);
    expect(months[1].totals.get("ARS")?.toNumber()).toBe(100);
  });
});
