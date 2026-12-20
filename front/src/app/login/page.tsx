import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/AuthForms";
import { BadgeLogin } from "@/components/auth/BadgeLogin";
import { getSessionUser } from "@/lib/auth";
import { safeAfterLogin } from "@/lib/navigation";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string; as?: string }> }) {
  const params = await searchParams;
  const user = await getSessionUser();
  if (user) redirect(safeAfterLogin(params.next, user.role));
  // Drivers log in by scanning their QR badge (/login?as=chauffeur), everyone else with e-mail and password.
  const driver = params.as === "chauffeur";
  return (
    <AuthShell mode={driver ? "driver" : "login"} next={params.next}>
      {driver
        ? <BadgeLogin next={params.next} expired={params.expired === "1"} />
        : <LoginForm next={params.next} expired={params.expired === "1"} />}
    </AuthShell>
  );
}
