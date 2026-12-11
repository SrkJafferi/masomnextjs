import { NextResponse } from "next/server";

import { isStagingDeployment } from "@/config/env";
import { ADMIN_LOGIN_PATH, getAdminDestination } from "@/features/auth/paths";
import { loginSchema, type LoginError } from "@/features/auth/schema";
import { recordAdminLogin } from "@/lib/auth/login-audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function redirectTo(destination: URL): NextResponse {
  return NextResponse.redirect(destination, {
    status: 303,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const requestUrl = new URL(request.url);
  const requestHost = request.headers.get("host") || requestUrl.host;
  const origin = new URL(
    process.env.MASOM_APP_ORIGIN || `${requestUrl.protocol}//${requestHost}`,
  ).origin;
  if (request.headers.get("origin") !== origin) {
    return new Response("Origin is not allowed.", { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return new Response("Invalid form data.", { status: 400 });
  const staging = isStagingDeployment();
  const loginPage = new URL(ADMIN_LOGIN_PATH, origin);

  if (form.get("intent") === "sign-out") {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: staging ? "local" : "global" });
    return redirectTo(loginPage);
  }

  const destination = getAdminDestination(form.get("redirectTo"));
  const parsed = loginSchema.safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });

  let loginError: LoginError;
  if (parsed.success) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (!error) {
      if (!staging) await recordAdminLogin();
      return redirectTo(new URL(destination, origin));
    }
    loginError = "credentials";
  } else {
    loginError = parsed.error.issues[0]?.path[0] === "password" ? "password" : "email";
  }
  loginPage.searchParams.set("redirectTo", destination);
  loginPage.searchParams.set("error", loginError);
  return redirectTo(loginPage);
}
