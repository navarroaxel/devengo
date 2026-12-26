import Decimal from "decimal.js";

/**
 * Checks over the ledger that look for the mistakes made while typing things in
 * by hand. Pure on purpose: the service loads the rows, this decides.
 *
 * A finding is a suggestion, never a verdict: every rule can be wrong about a
 * real movement, so nothing here edits or hides data.
 */

export type LedgerAccount = {
  id: string;
  name: string;
  type: string;
  currency: string;
};

export type LedgerTxn = {
  id: string;
  accountId: string;
  date: string;
  /** Signed decimal string. */
  amount: string;
  currency: string;
  description: string;
  externalRef: string | null;
  isAdjustment: boolean;
  /** One side of a transfer between two accounts. */
  isTransferLeg: boolean;
};

export type FindingKind =
  "currencyMismatch" | "possibleDuplicate" | "cardPaymentAsExpense";

export type Finding = {
  kind: FindingKind;
  accountId: string;
  /** The rows involved, newest first. */
  transactionIds: string[];
  date: string;
  amount: string;
  currency: string;
  description: string;
  /** The other account named in the description, for a card payment. */
  cardName?: string;
};

/** Lowercase, no accents, single spaces: descriptions are typed by hand. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** A card shorter than this ("MC") would match half of the descriptions. */
const MIN_CARD_NAME = 4;

/**
 * Money recorded in a currency other than its account's. The balance only adds
 * what is in the account's own currency, so these rows silently count for
 * nothing there.
 */
function currencyMismatches(
  txns: LedgerTxn[],
  accounts: Map<string, LedgerAccount>,
): Finding[] {
  return txns
    .filter((t) => {
      const a = accounts.get(t.accountId);
      return a !== undefined && a.currency !== t.currency;
    })
    .map((t) => ({ ...base(t), kind: "currencyMismatch" as const }));
}

/**
 * Two movements of one account, same day, same amount, that look like the same
 * purchase entered twice: their descriptions differ, or only one of them came
 * from an import. Identical descriptions are left alone, since buying the same
 * thing twice in a day is normal.
 */
function possibleDuplicates(txns: LedgerTxn[]): Finding[] {
  const groups = new Map<string, LedgerTxn[]>();
  for (const t of txns) {
    if (t.isTransferLeg || t.isAdjustment) continue;
    const key = [
      t.accountId,
      t.date,
      t.currency,
      new Decimal(t.amount).toFixed(8),
    ].join("|");
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const out: Finding[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const texts = new Set(group.map((t) => normalizeText(t.description)));
    const imported = group.filter((t) => t.externalRef !== null).length;
    const mixedOrigin = imported > 0 && imported < group.length;
    if (texts.size < 2 && !mixedOrigin) continue;
    out.push({
      ...base(group[0]),
      kind: "possibleDuplicate",
      transactionIds: group.map((t) => t.id),
    });
  }
  return out;
}

/**
 * Paying a card statement is a transfer to the card's account. Typed as an
 * expense it counts as spending a second time and leaves the card's debt
 * untouched. Spotted by the card's own name in the description.
 */
function cardPaymentsAsExpenses(
  txns: LedgerTxn[],
  accounts: LedgerAccount[],
): Finding[] {
  const cards = accounts
    .filter((a) => a.type === "credit_card")
    .map((a) => ({ name: a.name, text: normalizeText(a.name) }))
    .filter((c) => c.text.length >= MIN_CARD_NAME);
  if (cards.length === 0) return [];
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const out: Finding[] = [];
  for (const t of txns) {
    if (t.isTransferLeg || t.isAdjustment) continue;
    if (new Decimal(t.amount).gte(0)) continue;
    if (byId.get(t.accountId)?.type === "credit_card") continue;
    // Padded so a name only matches whole words: "divisas" is not "visa".
    const text = ` ${normalizeText(t.description)} `;
    // The longest name wins, so "Visa Banco Macro" is not read as "Visa".
    const card = cards
      .filter((c) => text.includes(` ${c.text} `))
      .sort((a, b) => b.text.length - a.text.length)[0];
    if (card)
      out.push({
        ...base(t),
        kind: "cardPaymentAsExpense",
        cardName: card.name,
      });
  }
  return out;
}

function base(t: LedgerTxn) {
  return {
    accountId: t.accountId,
    transactionIds: [t.id],
    date: t.date,
    amount: t.amount,
    currency: t.currency,
    description: t.description,
  };
}

/** Every finding over `txns` (already limited to the window to look at). */
export function checkLedger(
  txns: LedgerTxn[],
  accounts: LedgerAccount[],
): Finding[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return [
    ...currencyMismatches(txns, byId),
    ...possibleDuplicates(txns),
    ...cardPaymentsAsExpenses(txns, accounts),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
