import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  DEFAULT_WIDGETS,
  storedWidgetPrefsSchema,
  type WidgetPrefs,
} from "@/lib/schemas/widgets";
import { user } from "@/server/db/schema";

type Setting = Partial<
  Pick<
    typeof user.$inferInsert,
    | "baseCurrency"
    | "stablecoinPeg"
    | "variableIncomeTarget"
    | "icsToken"
    | "dashboardWidgets"
  >
>;

/** Updates the user's own preferences. */
export const updateUserSettings = (userId: string, values: Setting) =>
  getDb()
    .update(user)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(user.id, userId));

/** The ICS feed token and stablecoin setting shown on the settings page. */
export async function getFeedSettings(userId: string) {
  const [row] = await getDb()
    .select({ icsToken: user.icsToken, stablecoinPeg: user.stablecoinPeg })
    .from(user)
    .where(eq(user.id, userId));
  return row;
}

/** Who owns an ICS feed token, or null when it matches nobody. */
export async function userIdByIcsToken(token: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ id: user.id })
    .from(user)
    .where(eq(user.icsToken, token));
  return row?.id ?? null;
}

/** What the dashboard's markets and crypto cards show; the defaults until the user picks. */
export async function getWidgetPrefs(userId: string): Promise<WidgetPrefs> {
  const [row] = await getDb()
    .select({ widgets: user.dashboardWidgets })
    .from(user)
    .where(eq(user.id, userId));
  const parsed = storedWidgetPrefsSchema.safeParse(row?.widgets);
  // Fill in what older rows lack without touching what the user chose.
  return parsed.success
    ? { ...DEFAULT_WIDGETS, ...parsed.data }
    : DEFAULT_WIDGETS;
}

/**
 * Replaces only the given card's list. The merge happens in SQL so a save from
 * a stale tab cannot overwrite the other card, and a user with no stored choice
 * starts from the defaults.
 */
export const patchWidgetPrefs = (userId: string, patch: Partial<WidgetPrefs>) =>
  getDb()
    .update(user)
    .set({
      dashboardWidgets: sql`coalesce(${user.dashboardWidgets}, ${JSON.stringify(DEFAULT_WIDGETS)}::jsonb) || ${JSON.stringify(patch)}::jsonb`,
      updatedAt: new Date(),
    })
    .where(eq(user.id, userId));
