import { describe, expect, it } from "vitest";
import { accrueKind, importKind, refreshKind } from "./notify";

describe("refreshKind", () => {
  it("is green when every source answered, whatever it fetched", () => {
    expect(refreshKind({ ok: true, fetched: 12 })).toBe("success");
    expect(refreshKind({ ok: true, fetched: 0 })).toBe("success");
  });

  it("is amber when a source failed but some prices came in", () => {
    expect(refreshKind({ ok: false, fetched: 3 })).toBe("warning");
  });

  it("is red when a source failed and nothing came in", () => {
    expect(refreshKind({ ok: false, fetched: 0 })).toBe("error");
  });
});

describe("accrueKind", () => {
  it("is green, amber or red by how many payouts were added", () => {
    expect(accrueKind({ ok: true, payouts: 2 })).toBe("success");
    expect(accrueKind({ ok: false, payouts: 2 })).toBe("warning");
    expect(accrueKind({ ok: false, payouts: 0 })).toBe("error");
  });
});

describe("importKind", () => {
  it("is green only for an import that took every row", () => {
    expect(importKind({ ok: true, imported: 5 }, 0)).toBe("success");
  });

  it("is amber when rows were left out, unmatched or invalid", () => {
    expect(importKind({ ok: true, imported: 5 }, 1)).toBe("warning");
  });

  it("is amber when it stopped halfway, red when nothing was saved", () => {
    expect(importKind({ ok: false, imported: 200 }, 0)).toBe("warning");
    expect(importKind({ ok: false, imported: 0 }, 0)).toBe("error");
  });

  it("is red when the failure carries no count at all", () => {
    expect(importKind({ ok: false }, 3)).toBe("error");
  });
});
