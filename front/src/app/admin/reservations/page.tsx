import { AdminReservationsTable } from "@/components/admin/AdminReservationsTable";

export const dynamic = "force-dynamic";

export default function AdminReservationsPage() {
  return (
    <div>
      <div className="eyebrow">Suivi des réservations</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Réservations</h1>
      <p className="muted" style={{ marginTop: 8, marginBottom: 26, fontSize: "0.9rem" }}>
        Recherchez, filtrez et inspectez toutes les réservations enregistrées. Actualisation périodique via l&apos;API — aucun flux temps réel n&apos;est revendiqué.
      </p>
      <AdminReservationsTable />
    </div>
  );
}
