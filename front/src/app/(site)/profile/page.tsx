import { redirect } from "next/navigation";
import { CalendarDays, Mail, QrCode, ShieldCheck } from "lucide-react";
import { ProfileForm } from "@/components/profile/ProfileForm";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/profile");
  return (
    <div className="shell" style={{ paddingTop: 48, maxWidth: 900 }}>
      <div className="eyebrow">Mon compte</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Informations personnelles</h1>
      <div className="profile-grid">
        <div className="panel card-pad">
          <div style={{ width: 58, height: 58, borderRadius: 16, background: "var(--teal-soft)", color: "var(--teal-dark)", display: "grid", placeItems: "center", fontSize: "1.5rem", fontWeight: 800, marginBottom: 18 }}>
            {user.fullName.charAt(0).toUpperCase()}
          </div>
          <h2 className="section-title" style={{ fontSize: "1.2rem" }}>{user.fullName}</h2>
          <p className="muted" style={{ fontSize: "0.85rem", display: "flex", gap: 7, alignItems: "center", marginTop: 8, overflowWrap: "anywhere" }}>{user.email ? <><Mail size={14} style={{ flex: "none" }} />{user.email}</> : <><QrCode size={14} style={{ flex: "none" }} />Connexion par badge QR</>}</p>
          <div className="divider" style={{ margin: "20px 0" }} />
          <div style={{ display: "grid", gap: 12, fontSize: "0.85rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span className="muted">Rôle</span><span className="badge badge-neutral">{user.role === "client" ? "Passager" : user.role === "admin" ? "Administrateur" : "Chauffeur"}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span className="muted">Inscription</span><span className="mono">{new Date(user.createdAt).toLocaleDateString("fr-FR")}</span></div>
          </div>
        </div>
        <div className="panel card-pad">
          <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 20 }}><ShieldCheck size={18} style={{ color: "var(--teal)" }} /><h2 className="section-title" style={{ fontSize: "1.15rem", margin: 0 }}>Modifier le profil</h2></div>
          <ProfileForm user={user} />
        </div>
      </div>
      <div className="hint" style={{ display: "flex", gap: 8, marginTop: 20 }}><CalendarDays size={15} /> Vos billets et réservations restent associés à votre compte.</div>
    </div>
  );
}
