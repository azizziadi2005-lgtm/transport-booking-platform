import { DriversManager } from "@/components/admin/FleetManager";

export const dynamic = "force-dynamic";

export default function AdminDriversPage() {
  return (
    <div>
      <div className="eyebrow">Ressources humaines</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Chauffeurs</h1>
      <p className="muted" style={{ marginTop: 8, marginBottom: 26, fontSize: "0.9rem" }}>
        Enregistrez les chauffeurs afin de pouvoir les affecter aux trajets planifiés.
      </p>
      <DriversManager />
    </div>
  );
}
