import "./load-env";

async function main() {
  const { argentinaDatos } =
    await import("../src/server/providers/argentinadatos");
  const { upsertQuotes } = await import("../src/server/services/fx-db");
  const { seedCurrencies } = await import("../src/server/services/seed");

  await seedCurrencies(); // fx_rate has FKs to currency
  const quotes = (await argentinaDatos.getHistory?.()) ?? [];
  await upsertQuotes(quotes);
  console.log(`upserted ${quotes.length} quotes`);
}

main();
