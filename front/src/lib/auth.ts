import "server-only";
import { cookies } from "next/headers";
import type { Role, UserDTO } from "@/lib/types";
export const SESSION_COOKIE = "transport_session";

export async function getSessionUser(): Promise<UserDTO | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const backendUrl = process.env.BACKEND_URL;
    if (!backendUrl) throw new Error("BACKEND_URL is not configured");
    const response = await fetch(`${backendUrl}/api/auth/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.user as UserDTO;
  } catch {
    return null;
  }
}

export async function getSessionRole(): Promise<Role | null> {
  const user = await getSessionUser();
  return user?.role ?? null;
}

export function hasRole(user: UserDTO | null, roles: Role[]) {
  return !!user && roles.includes(user.role);
}
