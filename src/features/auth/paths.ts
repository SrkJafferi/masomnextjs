export const ADMIN_LOGIN_PATH = "/admin/login";
export const ADMIN_SESSION_PATH = "/api/admin/session";

export function getAdminDestination(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/admin";
  const origin = "https://masom.invalid";
  const destination = URL.parse(value, origin);
  if (
    !destination ||
    destination.origin !== origin ||
    (destination.pathname !== "/admin" && !destination.pathname.startsWith("/admin/"))
  ) {
    return "/admin";
  }
  return destination.pathname + destination.search + destination.hash;
}
