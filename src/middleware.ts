import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  if (process.env.MASOM_READ_ONLY !== "1") return updateSession(request);

  const response =
    request.method === "GET" || request.method === "HEAD"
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
