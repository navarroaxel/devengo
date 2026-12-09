import "./load-env";

// Usage: npm run prices:backfill [SYMBOL]
async function main() {
  const { backfillPrices } = await import("../src/server/services/investments");
  const r = await backfillPrices(process.argv[2]);
  console.log(`${r.instruments} instruments, ${r.stored} prices stored`);
  for (const f of r.failed) console.warn("failed:", f);
}

main().then(() => process.exit(0));
