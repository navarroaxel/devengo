import { toCsv } from "@/lib/csv";
import { requireSession } from "@/server/auth";
import {
  EXPORT_TABLES,
  exportAll,
  exportTable,
  type ExportTable,
} from "@/server/services/export";

// GET /api/export                  -> full JSON backup
// GET /api/export?table=<name>     -> that table as CSV
export async function GET(req: Request) {
  const session = await requireSession();
  const userId = session.user.id;
  const table = new URL(req.url).searchParams.get("table");
  const stamp = new Date().toISOString().slice(0, 10);

  if (!table) {
    const body = JSON.stringify(
      { exportedAt: new Date().toISOString(), tables: await exportAll(userId) },
      null,
      2,
    );
    return new Response(body, {
      headers: {
        "content-type": "application/json",
        "content-disposition": `attachment; filename="devengo-${stamp}.json"`,
        "cache-control": "no-store",
      },
    });
  }
  if (!EXPORT_TABLES.includes(table as ExportTable))
    return new Response("Unknown table", { status: 400 });
  return new Response(toCsv(await exportTable(userId, table as ExportTable)), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="devengo-${table}-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
