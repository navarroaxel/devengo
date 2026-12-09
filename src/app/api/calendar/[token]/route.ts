import Decimal from "decimal.js";
import { addDays } from "@/lib/bills/recurrence";
import { businessToday } from "@/lib/dates";
import { buildIcs } from "@/lib/ics";
import { listOccurrences } from "@/server/services/bills";
import { userIdByIcsToken } from "@/server/services/user-settings";

// Subscribe from Google Calendar. The URL token is the credential, so it can
// be rotated from Settings; unknown tokens get a plain 404.
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ token: string }> },
) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token))
    return new Response(null, { status: 404 });

  const userId = await userIdByIcsToken(token);
  if (!userId) return new Response(null, { status: 404 });

  const today = businessToday();
  const rows = await listOccurrences(
    userId,
    addDays(today, -30),
    addDays(today, 120),
  );
  const body = buildIcs(
    rows
      .filter((r) => r.status !== "paid" && r.status !== "skipped")
      .map((r) => {
        const value = r.amount ?? r.expectedAmount;
        return {
          uid: r.id,
          date: r.dueDate,
          summary: r.name,
          description: value
            ? `${r.currency} ${new Decimal(value).toFixed()}`
            : undefined,
        };
      }),
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=900",
    },
  });
}
