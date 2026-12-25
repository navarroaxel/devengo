import { describe, expect, it } from "vitest";
import { isStale, STALE_AFTER_MS } from "./stale";

describe("isStale", () => {
  const at = Date.UTC(2026, 11, 24, 12, 0, 0);

  it("is fresh under five minutes", () => {
    expect(isStale(at, at)).toBe(false);
    expect(isStale(at, at + STALE_AFTER_MS - 1)).toBe(false);
  });

  it("is stale from five minutes on", () => {
    expect(isStale(at, at + STALE_AFTER_MS)).toBe(true);
    expect(isStale(at, at + 60 * 60_000)).toBe(true);
  });

  it("is fresh when the browser clock is behind the server's", () => {
    expect(isStale(at, at - 60_000)).toBe(false);
  });
});
