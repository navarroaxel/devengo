// Imports credit-card statement history as expense transactions.
//
//   npx tsx --conditions react-server scripts/import-card-statements.mts <dir> [--apply]
//
// <dir> holds PDFs (read through `pdftotext -layout`) or the .txt output of it,
// in folders named Visa, MasterCard, MasterCard-Ciudad and MasterCard-MP.
// Without --apply nothing is written. Statements are only imported when their
// printed totals reconcile with the parsed lines. Re-running is idempotent
// (transaction.external_ref).
import { config } from "dotenv";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

config({ path: ".env.local" });

const ACCOUNTS = {
  visa: { name: "Visa Banco Macro", institution: "Banco Macro" },
  "mc-macro": { name: "Mastercard Banco Macro", institution: "Banco Macro" },
  "mc-ciudad": { name: "Mastercard Banco Ciudad", institution: "Banco Ciudad" },
  "mc-mp": { name: "Mastercard Mercadopago", institution: "Mercado Pago" },
} as const;
type CardId = keyof typeof ACCOUNTS;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function cardOf(rel: string): CardId | null {
  const top = rel.split(sep)[0].toLowerCase();
  if (top === "visa") return "visa";
  if (top === "mastercard") return "mc-macro";
  if (top === "mastercard-ciudad") return "mc-ciudad";
  if (top === "mastercard-mp") return "mc-mp";
  return null;
}

function readText(path: string): string {
  return path.endsWith(".pdf")
    ? execFileSync("pdftotext", ["-layout", path, "-"], {
        encoding: "utf8",
        maxBuffer: 64 << 20,
      })
    : readFileSync(path, "utf8");
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const dir = args.find((a) => !a.startsWith("--"));
  if (!dir)
    throw new Error("usage: import-card-statements.mts <dir> [--apply]");

  const { parseStatement, reconcile } =
    await import("../src/lib/card-statements/index");
  type Parsed = NonNullable<ReturnType<typeof parseStatement>>;

  const files = walk(dir)
    .filter((f) => /\.(pdf|txt)$/.test(f))
    .sort();
  const seenStatements = new Set<string>();
  const perCard = new Map<
    CardId,
    { statements: number; lines: Parsed["lines"]; closings: string[] }
  >();
  const failures: string[] = [];
  const skipped: string[] = [];

  type Row = {
    card: CardId;
    date: string;
    amount: string;
    currency: "ARS" | "USD";
    description: string;
    externalRef: string;
  };
  const rows: Row[] = [];

  for (const file of files) {
    const rel = relative(dir, file);
    const card = cardOf(rel);
    const name = rel.split(sep).at(-1)!;
    // Annual summaries (Consumos / Debitos / Resumen Anual) would double count.
    if (!card || !/(^|[_-])\d{4}-\d{2}\.|Resumen|20260-09/.test(name)) {
      skipped.push(`${rel} (annual summary or unknown folder)`);
      continue;
    }
    // Statement files carry the year in their name or in a year folder; the
    // Mercado Pago layout needs it because line dates have no year.
    const yearHint =
      Number(name.match(/(20\d{2})-\d{2}/)?.[1] ?? 0) || undefined;
    let parsed: Parsed | null;
    try {
      parsed = parseStatement(readText(file), { yearHint });
    } catch (e) {
      failures.push(`${rel}: parse error ${(e as Error).message}`);
      continue;
    }
    if (!parsed) {
      skipped.push(`${rel} (not a monthly statement)`);
      continue;
    }
    const key = `${card}:${parsed.closingDate}`;
    if (seenStatements.has(key)) {
      skipped.push(
        `${rel} (duplicate of statement closing ${parsed.closingDate})`,
      );
      continue;
    }
    const bad = reconcile(parsed);
    if (bad.length) {
      failures.push(
        `${rel}: ${bad.map((b) => `${b.name} expected ${b.expected} got ${b.actual} (diff ${b.difference})`).join("; ")}`,
      );
      continue;
    }
    seenStatements.add(key);

    const agg = perCard.get(card) ?? { statements: 0, lines: [], closings: [] };
    agg.statements++;
    agg.closings.push(parsed.closingDate);
    perCard.set(card, agg);

    const ordinals = new Map<string, number>();
    for (const l of parsed.lines) {
      if (l.kind !== "expense") continue;
      agg.lines.push(l);
      for (const [currency, value] of [
        ["ARS", l.ars],
        ["USD", l.usd],
      ] as const) {
        if (value === null || Number(value) === 0) continue;
        // Instalments show the original purchase date on every statement; the
        // charge really lands at this statement's close.
        const date =
          l.instalment && l.instalment.n > 1 ? parsed.closingDate : l.date;
        const inst = l.instalment
          ? ` (${l.instalment.n}/${l.instalment.m})`
          : "";
        const idKey = [
          date,
          l.description,
          currency,
          value,
          l.instalment ? `${l.instalment.n}/${l.instalment.m}` : "",
          l.reference ?? "",
        ].join("|");
        const n = ordinals.get(idKey) ?? 0;
        ordinals.set(idKey, n + 1);
        const hash = createHash("sha256")
          .update(`${idKey}|${n}`)
          .digest("hex")
          .slice(0, 20);
        rows.push({
          card,
          date,
          amount: negate(value),
          currency,
          description: (l.description + inst).slice(0, 200),
          externalRef: `card:${card}:${date}:${hash}`,
        });
      }
    }
  }

  // ---- report ----
  const { default: Decimal } = await import("decimal.js");
  console.log("Statements parsed per card:");
  for (const [card, a] of perCard) {
    const mine = rows.filter((r) => r.card === card);
    const dates = mine.map((r) => r.date).sort();
    const tot = (c: string) =>
      mine
        .filter((r) => r.currency === c)
        .reduce((s, r) => s.plus(r.amount), new Decimal(0))
        .neg()
        .toFixed(2);
    console.log(
      `  ${card}: ${a.statements} statements, ${mine.length} rows, ${dates[0]}..${dates.at(-1)}, ARS ${tot("ARS")}, USD ${tot("USD")}`,
    );
  }
  console.log(`Failed to reconcile / parse: ${failures.length}`);
  for (const f of failures) console.log("  " + f);
  console.log(`Skipped: ${skipped.length}`);
  for (const s of skipped) console.log("  " + s);
  console.log(`Rows total: ${rows.length}`);
  const refs = new Set(rows.map((r) => r.externalRef));
  if (refs.size !== rows.length) throw new Error("external_ref collision");
  if (!apply) {
    console.log("Dry run: pass --apply to write.");
    return;
  }

  // ---- write ----
  const { and, eq } = await import("drizzle-orm");
  const { getDb } = await import("../src/server/db");
  const { financeAccount, importBatch, transaction, user } =
    await import("../src/server/db/schema");
  const { loadNwData } = await import("../src/server/services/networth");
  const { netWorthAt } = await import("../src/lib/networth");
  const { businessToday } = await import("../src/lib/dates");
  const db = getDb();
  const users = await db.select({ id: user.id }).from(user);
  if (users.length !== 1)
    throw new Error(`expected 1 user, found ${users.length}`);
  const userId = users[0].id;
  const today = businessToday();

  const nw = async () => {
    const r = await netWorthAt(await loadNwData(userId, today), today);
    return `${r.total.ars.toFixed(2)} ARS / ${r.total.usd.toFixed(2)} USD`;
  };
  const before = await nw();

  const accountId = new Map<CardId, string>();
  for (const [card, a] of Object.entries(ACCOUNTS) as [
    CardId,
    (typeof ACCOUNTS)[CardId],
  ][]) {
    if (!perCard.has(card)) continue;
    const [existing] = await db
      .select()
      .from(financeAccount)
      .where(
        and(eq(financeAccount.userId, userId), eq(financeAccount.name, a.name)),
      );
    if (existing) {
      if (!existing.excludeFromNetWorth)
        await db
          .update(financeAccount)
          .set({ excludeFromNetWorth: true, updatedAt: new Date() })
          .where(eq(financeAccount.id, existing.id));
      accountId.set(card, existing.id);
      console.log(`Account reused: ${a.name}`);
    } else {
      const [c] = await db
        .insert(financeAccount)
        .values({
          userId,
          name: a.name,
          type: "credit_card",
          currency: "ARS",
          institution: a.institution,
          excludeFromNetWorth: true,
        })
        .returning({ id: financeAccount.id });
      accountId.set(card, c.id);
      console.log(`Account created: ${a.name}`);
    }
  }

  let inserted = 0;
  for (const [card, id] of accountId) {
    const mine = rows.filter((r) => r.card === card);
    const [batch] = await db
      .insert(importBatch)
      .values({
        userId,
        source: "card-statements",
        filename: `card-statements:${card}`,
        rowsTotal: mine.length,
      })
      .returning({ id: importBatch.id });
    let n = 0;
    for (let i = 0; i < mine.length; i += 500) {
      const res = await db
        .insert(transaction)
        .values(
          mine.slice(i, i + 500).map((r) => ({
            userId,
            date: r.date,
            accountId: id,
            amount: r.amount,
            currency: r.currency,
            description: r.description,
            importBatchId: batch.id,
            externalRef: r.externalRef,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: transaction.id });
      n += res.length;
    }
    await db
      .update(importBatch)
      .set({
        rowsImported: n,
        rowsSkipped: mine.length - n,
        updatedAt: new Date(),
      })
      .where(eq(importBatch.id, batch.id));
    console.log(`  ${card}: inserted ${n}, already present ${mine.length - n}`);
    inserted += n;
  }
  const after = await nw();
  console.log(
    `Inserted ${inserted}. Net worth before: ${before}; after: ${after}`,
  );
  console.log(
    before === after ? "Net worth unchanged." : "WARNING: net worth changed!",
  );
}

function negate(v: string): string {
  return v.startsWith("-") ? v.slice(1) : `-${v}`;
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
