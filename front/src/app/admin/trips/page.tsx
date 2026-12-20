import { TripsManager } from "@/components/admin/TripsManager";

export const dynamic = "force-dynamic";

export default function AdminTripsPage() {
  return (
    <div>
      <div className="eyebrow">Planification</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Trajets & horaires</h1>
      <p className="muted" style={{ marginTop: 8, marginBottom: 26, fontSize: "0.9rem" }}>
        Créez, modifiez et affectez un véhicule et un chauffeur à chaque trajet. Les disponibilités passagers suivent ces enregistrements.
      </p>
      <TripsManager />
    </div>
  );
}
