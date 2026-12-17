import { describe, expect, it } from "vitest";
import { committedByMonth, installmentPlans } from "./installments";

const c = (date: string, description: string, amount = "-1000") => ({
  date,
  description,
  amount,
  currency: "ARS",
  accountId: "visa",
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
        // First instalments carry the purchase date; this one is billed on
        // the next closing (02-10), so 03 and 04 are still to come.
        c("2024-01-10", "OLD (1/3)"),
        c("2023-06-10", "DONE (2/3)"), // ended 2023-07
        c("2024-02-10", "PAID (3/3)"),
      ],
      "2024-03",
    );
    expect(plans.map((p) => [p.description, p.pending])).toEqual([
      ["OLD", ["2024-03", "2024-04"]],
    ]);
  });

  it("keeps two equal purchases apart", () => {
    const plans = installmentPlans(
      [c("2024-02-05", "SHOP (1/3)"), c("2024-02-20", "SHOP (1/3)")],
      "2024-03",
    );
    expect(plans).toHaveLength(2);
  });

  it("treats instalments that differ by cents as one purchase", () => {
    // Seen on a real statement: the first instalment is 4 cents above the rest.
    const plans = installmentPlans(
      [
        c("2024-01-20", "MOD*SHOP (1/6)", "-37518.57"),
        c("2024-01-30", "MOD*SHOP (2/6)", "-37518.53"),
        c("2024-02-27", "MOD*SHOP (3/6)", "-37518.53"),
      ],
      "2024-03",
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ paid: 3, lastMonth: "2024-02" });
    expect(plans[0].pending).toHaveLength(3);
  });

  it("keeps apart purchases on the same plan whose amounts really differ", () => {
    const plans = installmentPlans(
      [
        c("2024-02-10", "SHOP (2/6)", "-36567.77"),
        c("2024-02-10", "SHOP (2/6)", "-37518.53"),
      ],
      "2024-03",
    );
    expect(plans.map((p) => p.amount.toFixed(2)).sort()).toEqual([
      "36567.77",
      "37518.53",
    ]);
  });

  it("projects nothing for a purchase that stopped while newer statements came in", () => {
    const plans = installmentPlans(
      [
        c("2023-11-27", "GONE (11/25)"), // never continued
        c("2024-02-26", "OTHER (3/6)"), // the card's statements go to February
      ],
      "2024-03",
    );
    expect(plans.map((p) => p.description)).toEqual(["OTHER"]);
  });

  it("still assumes a missing statement when nothing newer was imported", () => {
    const plans = installmentPlans([c("2024-01-10", "SHOP (1/6)")], "2024-03");
    expect(plans[0].pending[0]).toBe("2024-03");
  });

  it("judges each card by its own statements", () => {
    const plans = installmentPlans(
      [
        {
          ...c("2023-11-27", "SHOP (11/25)"),
          accountId: "visa",
          account: "Visa",
        },
        {
          ...c("2024-02-26", "OTHER (3/6)"),
          accountId: "mc",
          account: "Mastercard",
        },
      ],
      "2024-03",
    );
    // Visa has nothing newer imported, so its purchase is still projected.
    expect(plans.map((p) => p.description).sort()).toEqual(["OTHER", "SHOP"]);
  });

  it("keeps a finished purchase apart from an equal new one", () => {
    const plans = installmentPlans(
      [c("2024-02-26", "SHOP (3/3)"), c("2024-03-26", "SHOP (1/3)")],
      "2024-04",
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ paid: 1, lastMonth: "2024-03" });
    expect(plans[0].pending).toEqual(["2024-04", "2024-05"]);
  });

  it("follows overlapping purchases at different instalment numbers", () => {
    const plans = installmentPlans(
      [
        c("2024-01-26", "SHOP (1/6)"),
        c("2024-02-26", "SHOP (2/6)"),
        c("2024-02-26", "SHOP (1/6)"), // a second, equal purchase
        c("2024-03-26", "SHOP (3/6)"),
        c("2024-03-26", "SHOP (2/6)"),
      ],
      "2024-04",
    );
    expect(plans.map((p) => [p.paid, p.pending.length]).sort()).toEqual([
      [2, 4],
      [3, 3],
    ]);
  });

  it("does not take cents-apart tolerance for distinct purchases", () => {
    const plans = installmentPlans(
      [
        c("2024-02-26", "SHOP (2/6)", "-37518.53"),
        c("2024-02-26", "SHOP (1/6)", "-37528.53"), // ten pesos apart
      ],
      "2024-03",
    );
    expect(plans.map((p) => p.paid).sort()).toEqual([1, 2]);
  });

  it("bills a first instalment on the statement after the purchase", () => {
    // The statement closes on the 26th. A purchase on the 30th shows up
    // dated the 30th with (1/3) but is billed on the next closing.
    const plans = installmentPlans(
      [
        c("2024-01-26", "OTHER (2/3)"), // a closing date of this card
        c("2024-02-26", "OTHER (3/3)"),
        c("2024-01-30", "SHOP (1/3)"),
      ],
      "2024-03",
    );
    const shop = plans.find((p) => p.description === "SHOP")!;
    expect(shop.lastMonth).toBe("2024-02");
    expect(shop.pending).toEqual(["2024-03", "2024-04"]);
  });

  it("keeps a first instalment in its own month when the closing is later", () => {
    const plans = installmentPlans(
      [
        c("2024-01-26", "OTHER (2/3)"),
        c("2024-01-10", "SHOP (1/3)"), // billed on the 26th of the same month
      ],
      "2024-02",
    );
    expect(plans.find((p) => p.description === "SHOP")!.lastMonth).toBe(
      "2024-01",
    );
  });

  it("ignores a closing that is months away from the purchase", () => {
    // The only closing known is in June: it says nothing about a January
    // purchase, which has long since finished.
    const plans = installmentPlans(
      [c("2024-06-26", "OTHER (2/3)"), c("2024-01-10", "SHOP (1/3)")],
      "2024-07",
    );
    expect(plans.find((p) => p.description === "SHOP")).toBeUndefined();
  });

  it("tells apart two cards that share a name", () => {
    const plans = installmentPlans(
      [
        { ...c("2024-01-10", "SHOP (1/6)"), accountId: "a" },
        // The other "Visa" has newer statements; that says nothing about "a".
        { ...c("2024-03-26", "OTHER (3/6)"), accountId: "b" },
      ],
      "2024-04",
    );
    expect(plans.map((p) => p.description).sort()).toEqual(["OTHER", "SHOP"]);
  });

  it("uses ordinary expenses as proof a statement was imported", () => {
    const coverage = new Map([["visa", "2024-03"]]);
    const stopped = installmentPlans(
      [c("2024-01-10", "SHOP (1/6)")],
      "2024-04",
      coverage,
    );
    expect(stopped).toEqual([]);
    const fresh = installmentPlans(
      [c("2024-01-10", "SHOP (1/6)")],
      "2024-04",
      new Map([["visa", "2024-01"]]),
    );
    expect(fresh).toHaveLength(1);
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
