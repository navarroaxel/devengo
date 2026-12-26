import { describe, expect, it } from "vitest";
import {
  checkLedger,
  normalizeText,
  type LedgerAccount,
  type LedgerTxn,
} from "./integrity";

const accounts: LedgerAccount[] = [
  { id: "sueldo", name: "Sueldo", type: "bank", currency: "ARS" },
  { id: "expenses", name: "Expenses", type: "cash", currency: "ARS" },
  { id: "usd", name: "Expenses USD", type: "cash", currency: "USD" },
  {
    id: "mc",
    name: "Mastercard Banco Ciudad",
    type: "credit_card",
    currency: "ARS",
  },
  {
    id: "visa",
    name: "Visa Banco Macro",
    type: "credit_card",
    currency: "ARS",
  },
  { id: "v", name: "Visa", type: "credit_card", currency: "ARS" },
  { id: "mc2", name: "MC", type: "credit_card", currency: "ARS" },
];

let n = 0;
const txn = (over: Partial<LedgerTxn>): LedgerTxn => ({
  id: `t${++n}`,
  accountId: "expenses",
  date: "2026-12-10",
  amount: "-100.00000000",
  currency: "ARS",
  description: "",
  externalRef: null,
  isAdjustment: false,
  isTransferLeg: false,
  ...over,
});
const kinds = (t: LedgerTxn[]) => checkLedger(t, accounts).map((f) => f.kind);

describe("normalizeText", () => {
  it("ignores case, accents, punctuation and spacing", () => {
    expect(normalizeText("  Débito—MASTERCARD,  Banco Ciudad ")).toBe(
      "debito mastercard banco ciudad",
    );
  });
});

describe("currency mismatch", () => {
  it("flags money recorded in another currency than the account's", () => {
    const bad = txn({ accountId: "expenses", currency: "USD" });
    expect(checkLedger([bad], accounts)).toMatchObject([
      { kind: "currencyMismatch", transactionIds: [bad.id], currency: "USD" },
    ]);
  });

  it("leaves a matching currency alone", () => {
    expect(kinds([txn({ accountId: "usd", currency: "USD" })])).toEqual([]);
  });

  it("ignores a row whose account is unknown rather than guessing", () => {
    expect(kinds([txn({ accountId: "gone", currency: "USD" })])).toEqual([]);
  });
});

describe("possible duplicate", () => {
  it("flags the same amount on the same day and account with different descriptions", () => {
    const a = txn({ description: "OSDE 210", amount: "-192773.00000000" });
    const b = txn({ description: "health insurance", amount: "-192773" });
    const found = checkLedger([a, b], accounts);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: "possibleDuplicate" });
    expect(found[0].transactionIds.sort()).toEqual([a.id, b.id].sort());
  });

  it("flags a typed row next to an imported one, even with the same text", () => {
    const typed = txn({ description: "uber" });
    const imported = txn({ description: "uber", externalRef: "row:9" });
    expect(kinds([typed, imported])).toEqual(["possibleDuplicate"]);
  });

  it("leaves two identical purchases alone: buying twice in a day is normal", () => {
    expect(
      kinds([txn({ description: "chipa" }), txn({ description: "Chipa " })]),
    ).toEqual([]);
  });

  it("does not look across accounts, days or amounts", () => {
    expect(
      kinds([
        txn({ description: "a" }),
        txn({ description: "b", accountId: "sueldo" }),
        txn({ description: "c", date: "2026-12-11" }),
        txn({ description: "d", amount: "-101" }),
      ]),
    ).toEqual([]);
  });

  it("ignores transfer legs and balance adjustments", () => {
    expect(
      kinds([
        txn({ description: "a", isTransferLeg: true }),
        txn({ description: "b", isTransferLeg: true }),
        txn({ description: "c", isAdjustment: true }),
        txn({ description: "d", isAdjustment: true }),
      ]),
    ).toEqual([]);
  });

  it("compares amounts as decimals, not as text", () => {
    expect(
      kinds([
        txn({ description: "a", amount: "-10.5" }),
        txn({ description: "b", amount: "-10.50000000" }),
      ]),
    ).toEqual(["possibleDuplicate"]);
  });
});

describe("card payment typed as an expense", () => {
  it("flags an outflow named after a card, outside that card's account", () => {
    const pay = txn({
      accountId: "sueldo",
      description: "Mastercard Banco Ciudad",
      amount: "-1034242.26000000",
    });
    expect(checkLedger([pay], accounts)).toMatchObject([
      {
        kind: "cardPaymentAsExpense",
        cardName: "Mastercard Banco Ciudad",
        transactionIds: [pay.id],
      },
    ]);
  });

  it("matches however the card is written", () => {
    expect(
      kinds([
        txn({
          accountId: "sueldo",
          description: "pago MASTERCARD  banco ciudad dic",
        }),
      ]),
    ).toEqual(["cardPaymentAsExpense"]);
  });

  it("prefers the longest card name", () => {
    const f = checkLedger(
      [txn({ accountId: "sueldo", description: "Visa Banco Macro" })],
      accounts,
    );
    expect(f[0].cardName).toBe("Visa Banco Macro");
  });

  it("leaves a real transfer to the card alone", () => {
    expect(
      kinds([
        txn({
          accountId: "sueldo",
          description: "Mastercard Banco Ciudad",
          isTransferLeg: true,
        }),
      ]),
    ).toEqual([]);
  });

  it("leaves purchases made with the card, and refunds, alone", () => {
    expect(
      kinds([
        txn({ accountId: "mc", description: "Mastercard Banco Ciudad" }),
        txn({
          accountId: "sueldo",
          description: "Mastercard Banco Ciudad refund",
          amount: "50",
        }),
      ]),
    ).toEqual([]);
  });

  it("ignores cards whose name is too short to be told apart", () => {
    expect(
      kinds([txn({ accountId: "sueldo", description: "MC dinner" })]),
    ).toEqual([]);
  });

  it("does nothing without card accounts", () => {
    expect(
      checkLedger(
        [txn({ accountId: "sueldo", description: "Mastercard" })],
        accounts.filter((a) => a.type !== "credit_card"),
      ),
    ).toEqual([]);
  });
});

describe("ordering", () => {
  it("lists the newest first", () => {
    const old = txn({
      accountId: "expenses",
      currency: "USD",
      date: "2026-11-01",
    });
    const recent = txn({
      accountId: "expenses",
      currency: "USD",
      date: "2026-12-20",
    });
    expect(checkLedger([old, recent], accounts).map((f) => f.date)).toEqual([
      "2026-12-20",
      "2026-11-01",
    ]);
  });
});

describe("card names match whole words only", () => {
  const visa = [
    { id: "v", name: "Visa", type: "credit_card", currency: "ARS" },
  ];
  const bank = {
    id: "b",
    name: "Bank",
    type: "bank",
    currency: "ARS",
  };
  const spend = (description: string) =>
    checkLedger([txn({ accountId: "b", description })], [
      bank,
      ...visa,
    ] as never);

  it("does not read 'divisas' as the card Visa", () => {
    expect(spend("Compra de divisas")).toEqual([]);
  });
  it("still finds the card as a word, with punctuation and accents", () => {
    expect(spend("Pago VISA")).toHaveLength(1);
    expect(spend("pago-visa, resumen")).toHaveLength(1);
  });
});
