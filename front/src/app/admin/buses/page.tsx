import { BusesManager } from "@/components/admin/FleetManager";

export const dynamic = "force-dynamic";

export default function AdminBusesPage() {
  return (
    <div>
      <div className="eyebrow">Parc de véhicules</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Flotte</h1>
      <p className="muted" style={{ marginTop: 8, marginBottom: 26, fontSize: "0.9rem" }}>
        Gérez les véhicules utilisés pour les trajets. La capacité définie ici détermine le nombre de sièges sélectionnables.
      </p>
      <BusesManager />
    </div>
  );
}
