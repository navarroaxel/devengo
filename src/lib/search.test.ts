import { describe, expect, it } from "vitest";
import { escapeLike, matchesQuery } from "./search";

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
