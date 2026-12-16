import { describe, expect, it } from "vitest";
import { escapeLike, groupRuns, matchesQuery, transactionHref } from "./search";

describe("escapeLike", () => {
  it("escapes wildcards and backslashes", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});

describe("matchesQuery", () => {
  it("ignores case and accents", () => {
    expect(matchesQuery("Débito automático", "debito AUTO")).toBe(true);
  });
  it("requires every word", () => {
    expect(matchesQuery("Add transaction", "add bill")).toBe(false);
  });
  it("matches everything for an empty query", () => {
    expect(matchesQuery("Bills", "  ")).toBe(true);
  });
});

describe("transactionHref", () => {
  it("points at that day and description", () => {
    expect(transactionHref("2026-12-09", "Saldo inicial Wise")).toBe(
      "/transactions?from=2026-12-09&to=2026-12-09&q=Saldo+inicial+Wise",
    );
  });
  it("is distinct per result and omits an empty description", () => {
    expect(transactionHref("2026-12-09", "")).toBe(
      "/transactions?from=2026-12-09&to=2026-12-09",
    );
    expect(transactionHref("2026-12-08", "a")).not.toBe(
      transactionHref("2026-12-09", "a"),
    );
  });
});

describe("groupRuns", () => {
  it("groups consecutive items and keeps the order", () => {
    const runs = groupRuns([
      { group: "A", id: 1 },
      { group: "A", id: 2 },
      { group: "B", id: 3 },
      { group: "A", id: 4 },
    ]);
    expect(runs.map((r) => [r.group, r.items.map((i) => i.id)])).toEqual([
      ["A", [1, 2]],
      ["B", [3]],
      ["A", [4]],
    ]);
  });
  it("is empty for an empty list", () => {
    expect(groupRuns([])).toEqual([]);
  });
});
