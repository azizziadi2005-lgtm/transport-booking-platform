import { redirect } from "next/navigation";
import { VerifyPanel } from "@/components/admin/VerifyPanel";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DriverPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?as=chauffeur&next=/chauffeur");
  if (user.role !== "chauffeur") redirect("/");
  return (
    <div className="shell" style={{ paddingTop: 44 }}>
      <div className="eyebrow">Espace chauffeur</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Contrôle des billets</h1>
      <p className="muted" style={{ marginTop: 8, marginBottom: 26, fontSize: "0.9rem" }}>
        Vérifiez les billets à bord. Seule la validation serveur autorise le passage.
      </p>
      <VerifyPanel />
    </div>
  );
}
