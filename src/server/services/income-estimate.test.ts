import Decimal from "decimal.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IncomePlan } from "@/lib/income-projection";
import type { Summary } from "./summary";

vi.mock("server-only", () => ({}));
vi.mock("./summary", () => ({ summarize: vi.fn() }));
vi.mock("./transactions", () => ({ summaryRows: vi.fn() }));
vi.mock("./reference", () => ({ listCategories: vi.fn() }));

import { nextYearResult } from "./income-estimate";
import { listCategories } from "./reference";
import { summarize } from "./summary";
import { summaryRows } from "./transactions";

const bucket = (expense: string) => ({
  income: new Decimal(0),
  expense: new Decimal(expense),
});

function spent(totalUsd: string, byCategory: Record<string, string> = {}) {
  return {
    ars: bucket("0"),
    usd: bucket(totalUsd),
    byCategory: new Map(
      Object.entries(byCategory).map(([id, usd]) => [
        id,
        { ars: bucket("0"), usd: bucket(usd) },
      ]),
    ),
    unconverted: 0,
  } as Summary;
}

const plan: IncomePlan = {
  source: "salary",
  monthlyArs: new Decimal(200),
  netMonthlyArs: new Decimal(100),
  startMonth: "2027-01",
};
const rates = async () => "1000";
const mep = new Decimal(1000);

beforeEach(() => {
  vi.mocked(summaryRows).mockReset().mockResolvedValue([]);
  vi.mocked(summarize).mockReset();
  vi.mocked(listCategories).mockReset().mockResolvedValue([]);
});

describe("nextYearResult base period", () => {
  it("uses the months already closed this year", async () => {
    vi.mocked(summarize).mockResolvedValue(spent("3000"));
    const r = await nextYearResult("u1", "2026-04-15", rates, [plan], mep);
    expect(summaryRows).toHaveBeenCalledWith("u1", "2026-01-01", "2026-03-31");
    expect(r).toMatchObject({ year: 2027, baseYear: 2026, baseMonths: 3 });
  });

  it("falls back to the whole previous year in January", async () => {
    vi.mocked(summarize).mockResolvedValue(spent("12000"));
    const r = await nextYearResult("u1", "2027-01-10", rates, [plan], mep);
    expect(summaryRows).toHaveBeenCalledWith("u1", "2026-01-01", "2026-12-31");
    expect(r).toMatchObject({ year: 2027, baseYear: 2026, baseMonths: 12 });
  });

  it("uses January to November in December, since December is still open", async () => {
    vi.mocked(summarize).mockResolvedValue(spent("0"));
    await nextYearResult("u1", "2026-12-31", rates, [plan], mep);
    expect(summaryRows).toHaveBeenCalledWith("u1", "2026-01-01", "2026-11-30");
  });
});

describe("nextYearResult amounts", () => {
  it("scales closed-month spending to 12 months at today's MEP", async () => {
    vi.mocked(summarize).mockResolvedValue(spent("3000"));
    const r = await nextYearResult("u1", "2026-04-15", rates, [plan], mep);
    // 3000 USD over 3 months -> 12000 USD/year -> x1000 ARS
    expect(r.spending.toString()).toBe("12000000");
    expect(r.excluded.toString()).toBe("0");
    // net salary 100 x 12 months, starting in January 2027
    expect(r.income.toString()).toBe("1200");
    expect(r.gross.toString()).toBe("2400");
    expect(r.net.toString()).toBe(new Decimal(1200).minus(12000000).toString());
  });

  it("takes investment categories out of spending and reports them", async () => {
    vi.mocked(summarize).mockResolvedValue(
      spent("3000", { inv: "600", food: "2400" }),
    );
    vi.mocked(listCategories).mockResolvedValue([
      { id: "inv", isInvestment: true },
      { id: "food", isInvestment: false },
    ] as Awaited<ReturnType<typeof listCategories>>);
    const r = await nextYearResult("u1", "2026-04-15", rates, [plan], mep);
    expect(r.spending.toString()).toBe("9600000");
    expect(r.excluded.toString()).toBe("2400000");
  });

  it("never treats uncategorised spending as an investment", async () => {
    const s = spent("3000");
    s.byCategory.set(null, { ars: bucket("0"), usd: bucket("3000") });
    vi.mocked(summarize).mockResolvedValue(s);
    vi.mocked(listCategories).mockResolvedValue([
      { id: "inv", isInvestment: true },
    ] as Awaited<ReturnType<typeof listCategories>>);
    const r = await nextYearResult("u1", "2026-04-15", rates, [plan], mep);
    expect(r.excluded.toString()).toBe("0");
    expect(r.spending.toString()).toBe("12000000");
  });
});
