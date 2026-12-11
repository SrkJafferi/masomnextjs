import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { ADMIN_LOGIN_PATH, ADMIN_SESSION_PATH } from "@/features/auth/paths";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  if (process.env.MASOM_READ_ONLY !== "1") return updateSession(request);

  const { pathname, protocol, search } = request.nextUrl;
  const isRead = request.method === "GET" || request.method === "HEAD";
  const isSessionPost = request.method === "POST" && pathname === ADMIN_SESSION_PATH;
  const publicOrigin = process.env.MASOM_APP_ORIGIN;
  if (
    isRead &&
    pathname === ADMIN_LOGIN_PATH &&
    protocol !== "https:" &&
    publicOrigin?.startsWith("https://")
  ) {
    return NextResponse.redirect(new URL(pathname + search, publicOrigin), {
      headers: { "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  const response =
    isRead || isSessionPost
      ? await updateSession(request)
      : new NextResponse("This deployment is read-only.", {
          status: 405,
          headers: { Allow: "GET, HEAD" },
        });

  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: [
    /*
     * Run on every route except Next internals and static assets. This keeps
     * the Supabase session fresh site-wide and gates /admin.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)",
  ],
};
