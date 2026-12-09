import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);
const PUBLIC = /^\/(?:(?:en|es)\/)?login\/?$/;

// Optimistic check only: real validation happens in requireSession().
export default function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasLocale = /^\/(en|es)(\/|$)/.test(pathname);
  if (hasLocale && !PUBLIC.test(pathname) && !getSessionCookie(req)) {
    const locale = pathname.split("/")[1];
    return NextResponse.redirect(new URL(`/${locale}/login`, req.url));
  }
  return intl(req);
}

export const config = {
  // Skip API routes, Next internals and static files.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
