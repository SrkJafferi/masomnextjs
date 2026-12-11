import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { isStagingDeployment } from "@/config/env";
import { ADMIN_SESSION_PATH } from "@/features/auth/paths";
import { updateSession } from "@/lib/supabase/middleware";

const stagingHeaders = { "X-Robots-Tag": "noindex, nofollow" };

export async function middleware(request: NextRequest) {
  if (!isStagingDeployment()) return updateSession(request);

  const { pathname, protocol, search } = request.nextUrl;
  const isRead = request.method === "GET" || request.method === "HEAD";
  const publicOrigin = process.env.MASOM_APP_ORIGIN;
  if (protocol !== "https:" && publicOrigin?.startsWith("https://")) {
    if (!isRead) {
      return new NextResponse("HTTPS is required.", {
        status: 400,
        headers: stagingHeaders,
      });
    }
    const secureUrl = new URL(publicOrigin);
    secureUrl.pathname = pathname;
    secureUrl.search = search;
    return NextResponse.redirect(secureUrl, { headers: stagingHeaders });
  }

  const readOnly = process.env.MASOM_READ_ONLY === "1";
  const isSessionPost = request.method === "POST" && pathname === ADMIN_SESSION_PATH;
  const response =
    !readOnly || isRead || isSessionPost
      ? await updateSession(request)
      : new NextResponse("This deployment is read-only.", {
          status: 405,
          headers: { Allow: "GET, HEAD" },
        });

  response.headers.set("X-Robots-Tag", stagingHeaders["X-Robots-Tag"]);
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
