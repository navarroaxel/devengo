import { businessToday } from "@/lib/dates";
import { getCurrentFx } from "@/server/providers/fx-current";
import { upsertQuotes } from "@/server/services/fx-db";
import { refreshBenchmarks } from "@/server/services/benchmark";
import { refreshPrices } from "@/server/services/investments";
import { accrueEarn } from "@/server/services/earn";
import { accrueInvoices } from "@/server/services/invoice-plan";
import { accrueSalary } from "@/server/services/salary";
import { snapshotAllUsers } from "@/server/services/networth";

// Best-effort: each part reports its own failure and the next daily run retries.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const today = businessToday();
  const result: Record<string, unknown> = {};
  let failed = false;

  // Runs one best-effort step. A step may also report partial failure through
  // `isFailed` without throwing.
  const step = async <T>(
    name: string,
    fn: () => Promise<T>,
    isFailed: (r: T) => boolean = () => false,
  ) => {
    try {
      const r = await fn();
      result[name] = r;
      if (isFailed(r)) failed = true;
    } catch (error) {
      failed = true;
      result[name] = "failed";
      console.error(`${name} cron failed`, error);
    }
  };

  await step("fx", async () => {
    const quotes = await getCurrentFx(today);
    await upsertQuotes(quotes);
    return quotes.length;
  });
  await step(
    "prices",
    () => refreshPrices(today),
    (r) => r.failed.length > 0,
  );
  await step(
    "benchmarks",
    () => refreshBenchmarks(today),
    (r) => r.failed.length > 0,
  );
  // Interest first, so today's snapshot already includes it.
  await step(
    "earn",
    () => accrueEarn(today),
    (r) => r.failed.length > 0,
  );
  await step(
    "salary",
    () => accrueSalary(today),
    (r) => r.failed.length > 0,
  );
  await step("invoices", () => accrueInvoices(today));
  // Runs after prices/FX so today's snapshot uses the freshest values.
  await step(
    "netWorth",
    () => snapshotAllUsers(today),
    (r) => !!r.failed,
  );

  return Response.json(result, { status: failed ? 502 : 200 });
}
