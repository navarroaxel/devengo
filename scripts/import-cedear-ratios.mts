// Stores BYMA's official CEDEAR ratios on the user's cedear instruments
// (instrument.metadata.cedearRatio).
//
//   npx tsx --conditions react-server scripts/import-cedear-ratios.mts <BYMA-CEDEARs.pdf> [--apply]
//
// The PDF is read through `pdftotext -layout`. Without --apply nothing is written.
import { config } from "dotenv";
import { execFileSync } from "node:child_process";
import { parseCedearRatios } from "../src/lib/investments/cedear-ratio";

config({ path: ".env.local" });

const [file, ...flags] = process.argv.slice(2);
if (!file) throw new Error("usage: import-cedear-ratios.mts <pdf> [--apply]");
const apply = flags.includes("--apply");

const ratios = parseCedearRatios(
  execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" }),
);

const { getDb } = await import("../src/server/db");
const db = getDb();
const { instrument } = await import("../src/server/db/schema");
const { eq, and, sql } = await import("drizzle-orm");

const rows = await db
  .select()
  .from(instrument)
  .where(eq(instrument.type, "cedear"));
let n = 0;
for (const r of rows) {
  const ratio = ratios.get(r.symbol.replace(/\.AR$/i, ""));
  if (ratio === undefined) {
    console.log(`no ratio for ${r.symbol}`);
    continue;
  }
  console.log(`${r.symbol}: ${ratio}`);
  if (!apply) continue;
  await db
    .update(instrument)
    .set({
      metadata: sql`${instrument.metadata} || ${JSON.stringify({ cedearRatio: ratio })}::jsonb`,
    })
    .where(and(eq(instrument.id, r.id)));
  n++;
}
console.log(apply ? `updated ${n}` : "dry run (use --apply)");
process.exit(0);
