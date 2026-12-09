import { businessToday } from "@/lib/dates";
import { getCurrentFx } from "@/server/providers/fx-current";
import { upsertQuotes } from "@/server/services/fx-db";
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

  try {
    const quotes = await getCurrentFx(today);
    await upsertQuotes(quotes);
    result.fx = quotes.length;
  } catch (error) {
    failed = true;
    result.fx = "failed";
    console.error("fx cron failed", error);
  }

  try {
    const r = await refreshPrices(today);
    result.prices = r;
    if (r.failed.length) failed = true;
  } catch (error) {
    failed = true;
    result.prices = "failed";
    console.error("prices cron failed", error);
  }

  // Interest first, so today's snapshot already includes it.
  try {
    const r = await accrueEarn(today);
    result.earn = r;
    if (r.failed.length) failed = true;
  } catch (error) {
    failed = true;
    result.earn = "failed";
    console.error("earn cron failed", error);
  }

  try {
    const r = await accrueSalary(today);
    result.salary = r;
    if (r.failed.length) failed = true;
  } catch (error) {
    failed = true;
    result.salary = "failed";
    console.error("salary cron failed", error);
  }

  try {
    result.invoices = await accrueInvoices(today);
  } catch (error) {
    failed = true;
    result.invoices = "failed";
    console.error("invoice cron failed", error);
  }

  // Runs after prices/FX so today's snapshot uses the freshest values.
  try {
    const r = await snapshotAllUsers(today);
    result.netWorth = r;
    if (r.failed) failed = true;
  } catch (error) {
    failed = true;
    result.netWorth = "failed";
    console.error("net worth cron failed", error);
  }

  return Response.json(result, { status: failed ? 502 : 200 });
}
