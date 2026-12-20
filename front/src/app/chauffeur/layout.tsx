import type { ReactNode } from "react";
import { ClientFooter, ClientHeader } from "@/components/layout/ClientHeader";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/* The driver space lives outside the (site) group, so it had no header,
   no navigation and no way to log out. */
export default async function ChauffeurLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <ClientHeader user={user} />
      <div style={{ flex: 1 }}>{children}</div>
      <ClientFooter />
    </div>
  );
}
