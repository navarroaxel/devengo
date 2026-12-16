import { describe, expect, it } from "vitest";
import {
  filtersSchema,
  transactionSchema,
  transferSchema,
  transferNoteSchema,
} from "./transaction";

const id1 = "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11";
const id2 = "0f8fad5b-d9cb-469f-a165-70867728950e";

const validTxn = {
  date: "2025-03-10",
  accountId: id1,
  categoryId: null,
  type: "expense",
  amount: "1500.50",
  description: "Lunch",
};

const txnOk = (patch: object) =>
  transactionSchema.safeParse({ ...validTxn, ...patch }).success;

describe("transactionSchema", () => {
  it("accepts a valid expense and a null category", () => {
    expect(txnOk({})).toBe(true);
  });

  it("accepts comma decimals and up to 8 decimal places", () => {
    for (const amount of ["10,5", "0.00000001", "7"])
      expect(txnOk({ amount })).toBe(true);
  });

  it("rejects zero, negative, 9-decimal and non-numeric amounts", () => {
    for (const amount of ["0", "0,00", "-1", "1.123456789", "abc", "", "1e5"])
      expect(txnOk({ amount })).toBe(false);
  });

  it("trims the amount and the description", () => {
    const r = transactionSchema.parse({
      ...validTxn,
      amount: " 12 ",
      description: "  hi  ",
    });
    expect(r.amount).toBe("12");
    expect(r.description).toBe("hi");
  });

  it("enforces the description length and the type enum", () => {
    expect(txnOk({ description: "x".repeat(201) })).toBe(false);
    expect(txnOk({ type: "transfer" })).toBe(false);
  });

  it("rejects malformed dates and ids", () => {
    expect(txnOk({ date: "10/03/2025" })).toBe(false);
    expect(txnOk({ accountId: "nope" })).toBe(false);
  });
});

describe("transferSchema", () => {
  const valid = {
    date: "2025-03-10",
    fromAccountId: id1,
    toAccountId: id2,
    amountOut: "100",
    amountIn: "0.09",
    description: "",
  };
  const ok = (patch: object) =>
    transferSchema.safeParse({ ...valid, ...patch }).success;

  it("allows different amounts per side (cross-currency transfers)", () => {
    expect(ok({})).toBe(true);
  });

  it("rejects a transfer to the same account, reporting toAccountId", () => {
    const r = transferSchema.safeParse({ ...valid, toAccountId: id1 });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path).toEqual(["toAccountId"]);
  });

  it("rejects a non-positive amount on either side", () => {
    expect(ok({ amountIn: "0" })).toBe(false);
    expect(ok({ amountOut: "-3" })).toBe(false);
  });
});

describe("filtersSchema", () => {
  it("keeps a search as long as the longest description", () => {
    // The command palette links to a transaction by its description.
    const q = "x".repeat(200);
    expect(filtersSchema.parse({ q }).q).toBe(q);
    expect(filtersSchema.parse({ q: q + "x" }).q).toBeUndefined();
  });
  it("accepts an empty query", () => {
    expect(filtersSchema.parse({})).toEqual({});
  });

  it("coerces page from a string", () => {
    expect(filtersSchema.parse({ page: "3" }).page).toBe(3);
  });

  it("drops invalid values instead of failing the page", () => {
    const r = filtersSchema.parse({
      from: "yesterday",
      accountId: "nope",
      page: "0",
      q: "x".repeat(201),
    });
    expect(r.from).toBeUndefined();
    expect(r.accountId).toBeUndefined();
    expect(r.page).toBeUndefined();
    expect(r.q).toBeUndefined();
  });

  it("keeps valid values", () => {
    expect(
      filtersSchema.parse({
        from: "2025-01-01",
        to: "2025-01-31",
        currency: "ARS",
        q: "coffee",
      }),
    ).toMatchObject({ from: "2025-01-01", to: "2025-01-31", q: "coffee" });
  });
});

describe("transferNoteSchema", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  it("takes an id and a trimmed description", () => {
    expect(transferNoteSchema.parse({ id, description: "  rent  " })).toEqual({
      id,
      description: "rent",
    });
  });
  it("allows an empty description to clear the note", () => {
    expect(transferNoteSchema.safeParse({ id, description: "" }).success).toBe(
      true,
    );
  });
  it("rejects a bad id and a description over 200 characters", () => {
    expect(
      transferNoteSchema.safeParse({ id: "x", description: "a" }).success,
    ).toBe(false);
    expect(
      transferNoteSchema.safeParse({ id, description: "a".repeat(201) })
        .success,
    ).toBe(false);
  });
  it("ignores amounts and accounts: only the note can change", () => {
    const r = transferNoteSchema.parse({
      id,
      description: "x",
      amountOut: "999",
      fromAccountId: id,
    });
    expect(Object.keys(r).sort()).toEqual(["description", "id"]);
  });
});
