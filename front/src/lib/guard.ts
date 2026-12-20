import "server-only";
import type { UserDTO } from "@/lib/types";
import { getSessionUser } from "@/lib/auth";

export async function requireRole(roles: UserDTO["role"][]) {
  const user = await getSessionUser();
  if (!user || !roles.includes(user.role)) return null;
  return user;
}
