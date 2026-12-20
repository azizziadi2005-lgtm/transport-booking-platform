import { ReportsView } from "@/components/admin/ReportsView";

export const dynamic = "force-dynamic";

export default function AdminReportsPage() {
  return (
    <div>
      <div className="eyebrow">Analyse d&apos;activité</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Rapports & historique</h1>
      <p className="muted" style={{ marginTop: 8, marginBottom: 26, fontSize: "0.9rem" }}>
        Statistiques calculées à partir des réservations et trajets enregistrés. Export CSV disponible pour la période sélectionnée.
      </p>
      <ReportsView />
    </div>
  );
}
