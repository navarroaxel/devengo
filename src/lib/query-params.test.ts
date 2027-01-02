import { describe, expect, it } from "vitest";
import { dateParam, uuidParam } from "./query-params";

describe("uuidParam", () => {
  it("accepts a uuid, in any case, and normalizes it", () => {
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    expect(uuidParam(id)).toBe(id);
    // Upper case comes back lower case, the way ids are stored and compared.
    expect(uuidParam(id.toUpperCase())).toBe(id);
  });
  it("rejects what is not one, including 36 hyphens and hex soup", () => {
    for (const v of [
      undefined,
      "",
      "-".repeat(36),
      "a".repeat(36),
      "0f8fad5b-d9cb-469f-a165-70867728950",
      "0f8fad5b-d9cb-469f-a165-70867728950ez",
      "0f8fad5bd9cb469fa16570867728950e0000",
    ])
      expect(uuidParam(v)).toBeUndefined();
  });
});

describe("dateParam", () => {
  it("accepts real days, leap day included", () => {
    expect(dateParam("2026-02-28")).toBe("2026-02-28");
    expect(dateParam("2028-02-29")).toBe("2028-02-29");
    expect(dateParam("2026-12-31")).toBe("2026-12-31");
  });
  it("rejects impossible days and other shapes", () => {
    for (const v of [
      undefined,
      "",
      "2026-02-30",
      "2026-02-29",
      "2026-13-01",
      "2026-00-10",
      "2026-04-31",
      "2026-1-1",
      "26-01-01",
      "2026-01-01x",
    ])
      expect(dateParam(v)).toBeUndefined();
  });
});
