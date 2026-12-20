import type { Role } from "@/lib/types";

/** Reject external and role-incompatible return URLs from the login query string. */
export function safeAfterLogin(next: string | undefined, role: Role): string {
  const home = role === "admin" ? "/admin" : role === "chauffeur" ? "/chauffeur" : "/";
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\r\n]/.test(next)) return home;
  const path = next.split(/[?#]/)[0];
  if (path === "/admin" || path.startsWith("/admin/")) return role === "admin" ? next : home;
  if (path === "/chauffeur" || path.startsWith("/chauffeur/")) return role === "chauffeur" ? next : home;
  return next;
}
