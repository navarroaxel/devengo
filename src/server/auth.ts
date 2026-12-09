import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { getDb } from "@/server/db";
import * as schema from "@/server/db/schema";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

let _auth: ReturnType<typeof create> | undefined;

function create() {
  return betterAuth({
    database: drizzleAdapter(getDb(), { provider: "pg", schema }),
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      },
    },
    user: {
      additionalFields: {
        baseCurrency: { type: "string", required: false, input: true },
        stablecoinPeg: { type: "boolean", required: false, input: true },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Single-user app: reject every account except the allow-listed one.
          before: async (u) => {
            const allowed = process.env.ALLOWED_EMAIL?.toLowerCase();
            if (!allowed || u.email.toLowerCase() !== allowed) {
              throw new APIError("FORBIDDEN", { message: "email_not_allowed" });
            }
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

// Lazy so builds work without env vars.
export function getAuth() {
  return (_auth ??= create());
}

/** Returns the current session or null. Use `requireSession` in actions/pages. */
export async function getSession() {
  // Read headers first so prerendering stops here instead of touching the DB.
  const h = await headers();
  return getAuth().api.getSession({ headers: h });
}

/**
 * Must be the first call in every server action, route handler and protected
 * page: the proxy only does an optimistic cookie check.
 */
export async function requireSession(locale: string = routing.defaultLocale) {
  const session = await getSession();
  if (!session) redirect({ href: "/login", locale });
  return session!;
}
