import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, CalendarX2, History, Ticket } from "lucide-react";
import { ReservationRowActions } from "@/components/reservations/ReservationActions";
import { EmptyState } from "@/components/ui/Primitives";
import { getSessionUser } from "@/lib/auth";
import { cookies } from "next/headers";
import { serverApi } from "@/lib/server-api";
import { formatDateTime } from "@/components/trips/TripCard";
import { formatPrice, requestTime } from "@/lib/format";
import { reservationChangeable, type ReservationDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

function ReservationTable({ reservations, emptyTitle, now }: { reservations: ReservationDTO[]; emptyTitle: string; now: number }) {
  if (!reservations.length) return <EmptyState title={emptyTitle} description="Les réservations apparaîtront ici dès qu'elles seront enregistrées." />;
  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Référence</th><th>Trajet</th><th>Départ</th><th>Siège</th><th>Montant</th><th>Statut</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
          <tbody>
            {reservations.map((item) => (
              <tr key={item.id}>
                <td data-label="Référence"><Link href={`/reservations/${item.id}`} className="mono" style={{ color: "var(--teal)", fontWeight: 700 }}>{item.reference}</Link></td>
                <td data-label="Trajet">{item.trip.departure} → {item.trip.destination}</td>
                <td data-label="Départ" className="mono">{formatDateTime(item.trip.departAt)}</td>
                <td data-label="Siège" className="mono">{item.seatNumber}</td>
                <td data-label="Montant" className="mono">{formatPrice(item.amount)}</td>
                <td data-label="Statut"><span className={`badge ${item.status === "confirmee" ? "badge-success" : "badge-danger"}`}>{item.status === "confirmee" ? "Confirmée" : "Annulée"}</span></td>
                <td data-label="" style={{ textAlign: "right" }}><ReservationRowActions reservation={item} changeable={reservationChangeable(item, now)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default async function ReservationsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/reservations");
  const store = await cookies();
  const session = store.get("transport_session")?.value;
  const { reservations: all } = await serverApi<{ reservations: ReservationDTO[] }>("/api/reservations", {
    headers: session ? { cookie: `transport_session=${session}` } : {},
  });
  const now = requestTime();
  const upcoming = all.filter((item) => item.status === "confirmee" && new Date(item.trip.departAt).getTime() >= now);
  const past = all.filter((item) => item.status === "confirmee" && new Date(item.trip.departAt).getTime() < now);
  const cancelled = all.filter((item) => item.status === "annulee");

  return (
    <div className="shell" style={{ paddingTop: 48 }}>
      <div className="eyebrow">Espace passager</div>
      <h1 className="page-title" style={{ marginTop: 8 }}>Mes réservations</h1>
      <p className="muted" style={{ marginTop: 10, fontSize: "0.92rem" }}>Retrouvez vos billets, modifiez vos départs et consultez l&apos;historique de vos voyages.</p>

      <div className="kpi-trio">
        {[
          { icon: Ticket, label: "À venir", value: upcoming.length, color: "var(--teal)" },
          { icon: History, label: "Passées", value: past.length, color: "var(--info)" },
          { icon: CalendarX2, label: "Annulées", value: cancelled.length, color: "var(--danger)" },
        ].map((item) => (
          <div className="card card-pad kpi-trio-item" key={item.label}>
            <span style={{ width: 40, height: 40, flex: "none", borderRadius: 10, display: "grid", placeItems: "center", background: "var(--surface-alt)", color: item.color }}><item.icon size={19} /></span>
            <div><div className="mono" style={{ fontSize: "1.5rem", fontWeight: 700 }}>{item.value}</div><div className="muted" style={{ fontSize: "0.78rem" }}>{item.label}</div></div>
          </div>
        ))}
      </div>

      <section style={{ display: "grid", gap: 38 }}>
        <div>
          <h2 className="section-title" style={{ fontSize: "1.25rem", marginBottom: 14, display: "flex", alignItems: "center", gap: 9 }}><CalendarDays size={19} style={{ color: "var(--teal)" }} /> Réservations à venir</h2>
          <ReservationTable reservations={upcoming} emptyTitle="Aucun voyage à venir" now={now} />
        </div>
        <div>
          <h2 className="section-title" style={{ fontSize: "1.25rem", marginBottom: 14 }}>Historique des voyages</h2>
          <ReservationTable reservations={past} emptyTitle="Aucun voyage passé" now={now} />
        </div>
        <div>
          <h2 className="section-title" style={{ fontSize: "1.25rem", marginBottom: 14 }}>Réservations annulées</h2>
          <ReservationTable reservations={cancelled} emptyTitle="Aucune réservation annulée" now={now} />
        </div>
      </section>
    </div>
  );
}
